import {
  isCard,
  type ActionType,
  type Card,
  type HandAction,
  type HandPlayer,
  type HandWarning,
  type ParsedHand,
  type Pot,
  type Street,
  type TournamentEvent,
} from '@pokervision/shared';
import { AMOUNT, currencyOf, toUnits } from './amount';
import { HandError, parseHeader } from './header';
import { assignPositions } from './positions';

export type HandOutcome = { status: 'parsed'; hand: ParsedHand } | { status: 'skipped'; handId: string };

const TABLE_RE = /^Table '(.*)' (\d+)-max(.*?)Seat #(\d+) is the button/;
const SEAT_RE = new RegExp(`^Seat (\\d+): (.+) \\((${AMOUNT}) in chips(?:, (${AMOUNT}) bounty)?\\)(.*)$`);
const DEALT_RE = /^Dealt to (.+) \[([^\]]+)\]$/;
const STREET_RE = /^\*\*\* (?:(FIRST|SECOND) )?(FLOP|TURN|RIVER) \*\*\* (.*)$/;
const COLLECT_RE = new RegExp(`^ collected (${AMOUNT}) from (.*?pot(?:-\\d+)?)`);
const CASH_OUT_RE = new RegExp(`^ cashed out the hand for (${AMOUNT})`);
const UNCALLED_RE = new RegExp(`^Uncalled bet \\((${AMOUNT})\\) returned to (.+)$`);
const FINISH_RE = new RegExp(
  `^ (?:finished the tournament(?: in (\\d+)(?:st|nd|rd|th) place(?: and received (${AMOUNT})[^$€£\\d]*)?)?|wins the tournament(?: and receives (${AMOUNT}).*)?)\\.?$`,
);
const BOUNTY_RE = new RegExp(`^ wins (?:the )?(${AMOUNT}) (?:bounty )?for (?:eliminating|splitting the elimination of) `);
const REBUY_RE = new RegExp(
  `^ (re-buys and receives|takes the add-on and receives) ${AMOUNT} chips(?: for (${AMOUNT}))?`,
);

const POSTS: [RegExp, ActionType][] = [
  [/^posts the ante /, 'ante'],
  [/^posts small & big blinds? /, 'dead-blind'],
  [/^posts small blind /, 'small-blind'],
  [/^posts big blind /, 'big-blind'],
  [/^(?:posts )?(?:a )?straddles? /, 'straddle'],
];

/** Lines PokerStars writes between actions that carry no hand data. */
const NOISE = [
  / said, "/,
  / joins the table at seat #\d+/,
  / (?:leaves the table|is disconnected|is connected|is sitting out|sits out|has returned)$/,
  / has timed out(?: while (?:being )?disconnected)?$/,
  / was removed from the table for failing to post$/,
  / will be allowed to play after the button$/,
  / (?:has|have) .* seconds? left to act$/,
  / has requested TIME$/,
  / cannot afford /,
  / wins an entry to tournament /,
  /^Betting is capped$/,
  /^Hand was run twice$/,
  /: (?:doesn't show hand|sits out|is sitting out|mucks hand)$/,
];

function parseCards(text: string): Card[] {
  const cards = text.match(/[^\s[\]]+/g) ?? [];
  for (const card of cards) {
    if (!isCard(card)) throw new HandError('INVALID_CARD', `"${card}" is not a valid card`);
  }
  return cards;
}

interface Ledger {
  player: HandPlayer;
  /** Live money on the current street. Dead blinds and antes are excluded. */
  streetBet: number;
  put: number;
  returned: number;
  awarded: number;
  cashedOut: number | null;
}

/** Parses one record. Throws HandError when the record is malformed. */
export function parseHand(raw: string): HandOutcome {
  const lines = raw.split(/\r?\n/).map((l) => l.trimEnd());
  const header = parseHeader(lines[0] ?? '');
  const { handId, tournament } = header;

  const table = TABLE_RE.exec(lines[1] ?? '');
  if (!table) throw new HandError('INVALID_TABLE', 'The table line is missing or unreadable');
  const buttonSeat = Number(table[4]);
  const isPlayMoney = !tournament && (/Play Money/i.test(table[3]!) || header.currency === null);
  const isMoney = !tournament && !isPlayMoney;
  const units = (text: string) => toUnits(text, isMoney);
  const smallBlind = units(header.smallBlind);
  const bigBlind = units(header.bigBlind);

  const warnings: HandWarning[] = [];
  if (header.ambiguousTime) {
    warnings.push({
      code: 'AMBIGUOUS_TIMESTAMP',
      message: 'This time occurs twice because daylight saving time ended; the earlier one is used',
    });
  }

  let i = 2;
  const ledgers: Ledger[] = [];
  for (; i < lines.length; i++) {
    const seat = SEAT_RE.exec(lines[i]!);
    if (!seat) break;
    ledgers.push({
      player: {
        seat: Number(seat[1]),
        name: seat[2]!,
        isHero: false,
        dealtIn: false,
        position: null,
        startingStack: units(seat[3]!),
        endingStack: null,
        bounty: seat[4] ? toUnits(seat[4], currencyOf(seat[4]) !== null) : null,
        cards: null,
        cardSource: null,
        invested: 0,
        collected: 0,
        net: null,
      },
      streetBet: 0,
      put: 0,
      returned: 0,
      awarded: 0,
      cashedOut: null,
    });
  }
  if (ledgers.length === 0) throw new HandError('NO_SEATS', 'No seated players found');

  const summaryAt = lines.indexOf('*** SUMMARY ***');
  if (summaryAt === -1) {
    throw new HandError('INCOMPLETE_HAND', 'The hand has no summary; the file may have been cut off');
  }

  const dealtTo = lines.slice(i, summaryAt).map((l) => DEALT_RE.exec(l)).find(Boolean);
  if (!dealtTo) return { status: 'skipped', handId };
  const hero = ledgers.find((l) => l.player.name === dealtTo[1]);
  if (!hero) throw new HandError('NO_SEATS', `"${dealtTo[1]}" was dealt cards but has no seat`);
  const heroCards = parseCards(dealtTo[2]!);
  if (heroCards.length !== 2) throw new HandError('INVALID_CARD', "A Hold'em hand must have two hole cards");
  Object.assign(hero.player, { isHero: true, cards: heroCards, cardSource: 'dealt' });

  // Longest names first, so that "Bob" never claims a line that belongs to "Bob: x".
  const byName = [...ledgers].sort((a, b) => b.player.name.length - a.player.name.length);
  const ownerOf = (line: string, separator: string) =>
    byName.find((l) => line.startsWith(l.player.name + separator));

  const actions: HandAction[] = [];
  const tournamentEvents: TournamentEvent[] = [];
  let street: Street = 'preflop';
  let hasShowdown = false;
  let atShowdown = false;
  let board: Card[] = [];
  let secondBoard: Card[] | null = null;
  let smallBlindSeat: number | null = null;
  let bigBlindSeat: number | null = null;

  const reveal = (ledger: Ledger, cards: Card[], source: 'shown' | 'mucked') => {
    const { player } = ledger;
    if (player.isHero || cards.length === 0) return;
    if (player.cards && player.cards.length >= cards.length) return;
    player.cards = cards;
    player.cardSource = source;
  };

  const act = (ledger: Ledger, text: string): boolean => {
    const allIn = / and is all-in\b/.test(text);
    const base = { street: atShowdown ? ('showdown' as const) : street, player: ledger.player.name, allIn };
    const push = (type: ActionType, amount = 0, extra: Partial<HandAction> = {}) => {
      actions.push({ ...base, type, amount, toAmount: null, ...extra });
      return true;
    };
    const pay = (amount: number, live = amount) => {
      ledger.put += amount;
      ledger.streetBet += live;
    };
    const first = (re: RegExp) => new RegExp(re.source + `(${AMOUNT})`).exec(text)?.[1];

    for (const [re, type] of POSTS) {
      const found = first(re);
      if (!found) continue;
      const amount = units(found);
      let live = amount;
      if (type === 'ante') live = 0;
      if (type === 'dead-blind') live = Math.min(amount, bigBlind);
      if (type === 'small-blind') {
        // A second small blind is a returning player's missed blind, which is dead money.
        if (smallBlindSeat === null) smallBlindSeat = ledger.player.seat;
        else live = 0;
      }
      if (type === 'big-blind') bigBlindSeat ??= ledger.player.seat;
      pay(amount, live);
      return push(type, amount);
    }

    if (text === 'checks') return push('check');
    if (/^folds\b/.test(text)) {
      const cards = /\[([^\]]+)\]/.exec(text);
      if (cards) reveal(ledger, parseCards(cards[1]!), 'shown');
      return push('fold');
    }
    const call = first(/^calls /);
    if (call) {
      pay(units(call));
      return push('call', units(call));
    }
    const bet = first(/^bets /);
    if (bet) {
      pay(units(bet));
      return push('bet', units(bet));
    }
    const raise = new RegExp(`^raises ${AMOUNT} to (${AMOUNT})`).exec(text);
    if (raise) {
      const toAmount = units(raise[1]!);
      const amount = toAmount - ledger.streetBet;
      pay(amount);
      return push('raise', amount, { toAmount });
    }
    const show = /^shows \[([^\]]+)\](?: \((.*)\))?/.exec(text);
    if (show) {
      const cards = parseCards(show[1]!);
      reveal(ledger, cards, 'shown');
      return push('show', 0, { cards, description: show[2] });
    }
    if (text === 'mucks hand') return push('muck');
    return false;
  };

  const tournamentEvent = (player: string, text: string): boolean => {
    const finish = FINISH_RE.exec(text);
    if (finish) {
      const won = text.startsWith(' wins');
      const prize = finish[2] ?? finish[3];
      const currency = prize ? currencyOf(prize) : null;
      tournamentEvents.push({
        kind: 'finish',
        player,
        place: won ? 1 : finish[1] ? Number(finish[1]) : null,
        prize: prize && currency ? toUnits(prize, true) : null,
        currency,
      });
      return true;
    }
    const bounty = BOUNTY_RE.exec(text);
    if (bounty) {
      const currency = currencyOf(bounty[1]!);
      tournamentEvents.push({ kind: 'bounty', player, amount: toUnits(bounty[1]!, currency !== null), currency });
      return true;
    }
    const rebuy = REBUY_RE.exec(text);
    if (rebuy) {
      const currency = rebuy[2] ? currencyOf(rebuy[2]) : null;
      tournamentEvents.push({
        kind: rebuy[1]!.startsWith('re-buys') ? 'rebuy' : 'addon',
        player,
        amount: rebuy[2] && currency ? toUnits(rebuy[2], true) : null,
        currency,
      });
      return true;
    }
    return false;
  };

  for (; i < summaryAt; i++) {
    const line = lines[i]!;
    if (!line) continue;
    if (line === '*** HOLE CARDS ***' || DEALT_RE.test(line)) continue;

    const marker = STREET_RE.exec(line);
    if (marker) {
      const cards = parseCards(marker[3]!);
      const expected = { FLOP: 3, TURN: 4, RIVER: 5 }[marker[2]!];
      if (cards.length !== expected) throw new HandError('INVALID_CARD', `The ${marker[2]} line has the wrong number of cards`);
      if (marker[1] === 'SECOND') secondBoard = cards;
      else {
        board = cards;
        street = marker[2]!.toLowerCase() as Street;
        for (const l of ledgers) l.streetBet = 0;
      }
      continue;
    }
    if (/^\*\*\* (?:(?:FIRST|SECOND) )?SHOW ?DOWN \*\*\*$/.test(line)) {
      hasShowdown = atShowdown = true;
      continue;
    }

    const actor = ownerOf(line, ': ');
    if (actor && act(actor, line.slice(actor.player.name.length + 2))) continue;

    const uncalled = UNCALLED_RE.exec(line);
    const receiver = uncalled && ledgers.find((l) => l.player.name === uncalled[2]);
    if (uncalled && receiver) {
      const amount = units(uncalled[1]!);
      receiver.returned += amount;
      actions.push({ street, player: receiver.player.name, type: 'uncalled-return', amount, toAmount: null, allIn: false });
      continue;
    }

    const subject = ownerOf(line, ' ');
    if (subject) {
      const rest = line.slice(subject.player.name.length);
      const collect = COLLECT_RE.exec(rest);
      const cashOut = CASH_OUT_RE.exec(rest);
      if (collect || cashOut) {
        const amount = units((collect ?? cashOut)![1]!);
        if (collect) subject.awarded += amount;
        else subject.cashedOut = amount;
        actions.push({
          street: atShowdown ? 'showdown' : street,
          player: subject.player.name,
          type: collect ? 'collect' : 'cash-out',
          amount,
          toAmount: null,
          allIn: false,
          ...(collect ? { pot: collect[2]! } : {}),
        });
        continue;
      }
      if (tournament && tournamentEvent(subject.player.name, rest)) continue;
    }
    if (NOISE.some((re) => re.test(line))) continue;
    warnings.push({ code: 'UNRECOGNIZED_LINE', message: line });
  }

  // Summary
  const summary = lines.slice(summaryAt + 1);
  const totalLine = summary.find((l) => l.startsWith('Total pot '));
  const total = totalLine && new RegExp(`^Total pot (${AMOUNT})(.*?)\\| Rake (${AMOUNT})`).exec(totalLine);
  if (!total) throw new HandError('MISSING_TOTAL_POT', 'The summary has no readable total pot');
  const totalPot = units(total[1]!);
  const rake = units(total[3]!);
  const pots: Pot[] = [{ kind: 'total', index: 0, amount: totalPot }];
  for (const m of total[2]!.matchAll(new RegExp(`(Main|Side) pot(?:-(\\d+))? (${AMOUNT})`, 'g'))) {
    pots.push({ kind: m[1] === 'Main' ? 'main' : 'side', index: Number(m[2] ?? (m[1] === 'Main' ? 0 : 1)), amount: units(m[3]!) });
  }

  const inSummary = new Set<string>();
  for (const line of summary) {
    const prefix = /^Seat \d+: /.exec(line)?.[0];
    const ledger = prefix && ownerOf(line.slice(prefix.length), ' ');
    if (!prefix || !ledger) continue;
    inSummary.add(ledger.player.name);
    const cards = /\b(showed|mucked) \[([^\]]+)\]/.exec(line.slice(prefix.length + ledger.player.name.length));
    if (cards) reveal(ledger, parseCards(cards[2]!), cards[1] === 'showed' ? 'shown' : 'mucked');
  }

  // Everyone dealt in either posts or acts, so a player with no action was sitting out.
  const active = new Set(actions.map((a) => a.player));
  for (const { player } of ledgers) player.dealtIn = player.isHero || active.has(player.name);
  const missing = ledgers.find((l) => l.player.dealtIn && !inSummary.has(l.player.name));
  if (missing) throw new HandError('INCOMPLETE_HAND', 'The summary is cut off before the last player');

  const invested = ledgers.reduce((sum, l) => sum + l.put - l.returned, 0);
  const awarded = ledgers.reduce((sum, l) => sum + l.awarded, 0);
  const balanced = invested === totalPot && awarded + rake === totalPot;
  if (!balanced) {
    warnings.push({
      code: 'POT_MISMATCH',
      message: `Contributions (${invested}), awards (${awarded}) and rake (${rake}) do not match the stated pot (${totalPot}); results for this hand are left unknown`,
    });
  }
  if (ledgers.some((l) => l.cashedOut !== null)) {
    warnings.push({ code: 'CASH_OUT', message: 'All-in Cash Out was used; the cash-out amount replaces the pot award' });
  }
  if (secondBoard) warnings.push({ code: 'RUN_IT_TWICE', message: 'The board was run twice' });

  const positions = assignPositions(
    ledgers.filter((l) => l.player.dealtIn).map((l) => l.player.seat),
    buttonSeat,
    smallBlindSeat,
    bigBlindSeat,
  );
  for (const l of ledgers) {
    const { player } = l;
    player.position = positions.get(player.seat) ?? null;
    player.invested = l.put - l.returned;
    player.collected = l.cashedOut ?? l.awarded;
    if (balanced) {
      player.net = player.collected - player.invested;
      player.endingStack = player.startingStack + player.net;
    }
  }

  const postedAnte = actions.reduce((max, a) => (a.type === 'ante' ? Math.max(max, a.amount) : max), 0);
  return {
    status: 'parsed',
    hand: {
      handId,
      format: tournament ? 'tournament' : 'cash',
      isZoom: header.isZoom,
      isPlayMoney,
      bettingType: header.bettingType,
      currency: isMoney ? header.currency : null,
      smallBlind,
      bigBlind,
      ante: header.ante ? units(header.ante) : postedAnte,
      tournament,
      playedAt: header.playedAt,
      timestampRaw: header.timestampRaw,
      tableName: table[1]!,
      maxSeats: Number(table[2]),
      buttonSeat,
      hero: hero.player.name,
      heroCards,
      board,
      secondBoard,
      players: ledgers.map((l) => l.player),
      actions,
      pots,
      totalPot,
      rake,
      hasShowdown,
      tournamentEvents,
      warnings,
      raw,
    },
  };
}
