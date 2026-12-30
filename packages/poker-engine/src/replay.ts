import { formatAmount, STREETS, type Card, type HandAction, type ParsedHand, type Street } from '@pokervision/shared';
import { evaluateHand } from './evaluate';

export interface ReplayPlayer {
  seat: number;
  name: string;
  isHero: boolean;
  dealtIn: boolean;
  stack: number;
  /** Chips in front of the player on this street. */
  bet: number;
  folded: boolean;
  allIn: boolean;
  /** Cards visible at this point of the replay. Null means not revealed yet, or never revealed. */
  cards: Card[] | null;
  lastAction: string | null;
  /** Hand made with the visible board, when it can be determined. */
  ranking: string | null;
}

export interface ReplayStep {
  street: Street | 'showdown';
  description: string;
  actor: string | null;
  board: Card[];
  secondBoard: Card[] | null;
  /** All chips in the middle, current bets included. */
  pot: number;
  players: ReplayPlayer[];
}

const BOARD_SIZE: Record<Street, number> = { preflop: 0, flop: 3, turn: 4, river: 5 };

function describe(action: HandAction, money: (n: number) => string): string {
  const amount = money(action.amount);
  const allIn = action.allIn ? ' and is all-in' : '';
  switch (action.type) {
    case 'ante': return `posts the ante ${amount}${allIn}`;
    case 'small-blind': return `posts small blind ${amount}${allIn}`;
    case 'big-blind': return `posts big blind ${amount}${allIn}`;
    case 'dead-blind': return `posts small and big blinds ${amount}${allIn}`;
    case 'straddle': return `straddles ${amount}${allIn}`;
    case 'fold': return 'folds';
    case 'check': return 'checks';
    case 'call': return `calls ${amount}${allIn}`;
    case 'bet': return `bets ${amount}${allIn}`;
    case 'raise': return `raises to ${money(action.toAmount ?? action.amount)}${allIn}`;
    case 'uncalled-return': return `takes back an uncalled ${amount}`;
    case 'collect': return `wins ${amount} from the ${action.pot ?? 'pot'}`;
    case 'show': return `shows ${action.cards?.join(' ') ?? 'cards'}`;
    case 'muck': return 'mucks';
    case 'cash-out': return `cashes out for ${amount}`;
  }
}

/** Turns a parsed hand into the ordered table states of a replay. Historical hands only. */
export function buildReplay(hand: ParsedHand): ReplayStep[] {
  const money = (n: number) => formatAmount(n, hand.currency);
  const players: ReplayPlayer[] = hand.players.map((p) => ({
    seat: p.seat,
    name: p.name,
    isHero: p.isHero,
    dealtIn: p.dealtIn,
    stack: p.startingStack,
    bet: 0,
    folded: false,
    allIn: false,
    cards: p.isHero ? p.cards : null,
    lastAction: null,
    ranking: null,
  }));
  const steps: ReplayStep[] = [];
  let pot = 0;
  let street: Street = 'preflop';

  const snapshot = (at: ReplayStep['street'], actor: string | null, description: string) => {
    const board = hand.board.slice(0, BOARD_SIZE[street]);
    const second = hand.secondBoard?.slice(0, BOARD_SIZE[street]) ?? null;
    steps.push({
      street: at,
      actor,
      description,
      board,
      // Streets dealt before the board was split are identical on both boards.
      secondBoard: second && second.join() !== board.join() ? second : null,
      pot,
      players: players.map((p) => ({
        ...p,
        ranking: p.cards?.length === 2 && !p.folded ? (evaluateHand([...p.cards, ...board])?.description ?? null) : null,
      })),
    });
  };

  const dealTo = (target: Street) => {
    while (street !== target) {
      const next = STREETS[STREETS.indexOf(street) + 1]!;
      if (hand.board.length < BOARD_SIZE[next]) return;
      street = next;
      for (const p of players) {
        p.bet = 0;
        if (!p.folded && !p.allIn) p.lastAction = null;
      }
      const dealt = hand.board.slice(next === 'flop' ? 0 : BOARD_SIZE[next] - 1, BOARD_SIZE[next]);
      snapshot(street, null, `${next[0]!.toUpperCase()}${next.slice(1)}: ${dealt.join(' ')}`);
    }
  };

  snapshot('preflop', null, 'Cards are dealt');
  for (const action of hand.actions) {
    dealTo(action.street === 'showdown' ? 'river' : action.street);
    const player = players.find((p) => p.name === action.player)!;
    const text = describe(action, money);
    player.lastAction = text;
    player.allIn ||= action.allIn;
    switch (action.type) {
      case 'fold':
        player.folded = true;
        break;
      case 'show':
        player.cards = action.cards ?? player.cards;
        break;
      case 'uncalled-return':
        pot -= action.amount;
        player.stack += action.amount;
        player.bet -= action.amount;
        player.allIn = false;
        break;
      case 'collect':
        for (const p of players) p.bet = 0;
        player.allIn = false;
        pot -= action.amount;
        player.stack += action.amount;
        break;
      case 'check':
      case 'muck':
      case 'cash-out':
        break;
      default:
        pot += action.amount;
        player.stack -= action.amount;
        // Antes go straight to the middle.
        if (action.type !== 'ante') player.bet += action.amount;
    }
    snapshot(action.street, player.name, text);
  }

  const mucked = hand.players.filter((p) => p.cardSource === 'mucked');
  if (mucked.length > 0) {
    for (const p of mucked) players.find((r) => r.name === p.name)!.cards = p.cards;
    snapshot('showdown', null, `Mucked at showdown: ${mucked.map((p) => `${p.name} ${p.cards!.join(' ')}`).join(', ')}`);
  }
  return steps;
}
