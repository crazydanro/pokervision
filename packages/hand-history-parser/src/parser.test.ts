import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseHands, parseTournamentSummary, decodeFile } from './index';
import { assignPositions } from './positions';
import { parseHeader } from './header';
import { parseTimestamp } from './timestamp';

const fixture = (name: string) =>
  decodeFile(readFileSync(new URL(`../../../tests/fixtures/${name}`, import.meta.url)));
const only = <T>(list: T[], i = 0): T => {
  const item = list[i];
  if (!item) throw new Error(`no item ${i}`);
  return item;
};

describe('cash hands', () => {
  const { hands, skipped, errors } = parseHands(fixture('cash.txt'));

  it('parses every hand the user was dealt into and skips the observed one', () => {
    expect(errors).toEqual([]);
    expect(hands.map((h) => h.handId)).toEqual(['240000000001', '240000000002', '240000000003']);
    expect(skipped).toMatchObject([{ handId: '240000000004', reason: 'HERO_NOT_DEALT' }]);
    expect(hands.flatMap((h) => h.warnings)).toEqual([]);
  });

  it('reads a hand that goes to showdown', () => {
    const hand = only(hands);
    expect(hand).toMatchObject({
      format: 'cash',
      currency: 'USD',
      smallBlind: 5,
      bigBlind: 10,
      tableName: 'Halley II',
      hero: 'HeroRO',
      heroCards: ['As', 'Kd'],
      board: ['Ah', '7c', '2d', '9s', 'Kc'],
      totalPot: 1185,
      rake: 55,
      hasShowdown: true,
      timestampRaw: '2026/11/10 20:00:00 ET',
    });
    expect(new Date(hand.playedAt).toISOString()).toBe('2026-11-11T01:00:00.000Z');
    const player = (name: string) => hand.players.find((p) => p.name === name)!;
    expect(player('HeroRO')).toMatchObject({ position: 'BTN', invested: 585, collected: 1130, net: 545, endingStack: 1560 });
    expect(player('player: two')).toMatchObject({ position: 'CO', cards: ['Ad', 'Qh'], cardSource: 'mucked', net: -585 });
    expect(player('Villain (One)')).toMatchObject({ position: 'UTG', cards: null, cardSource: null });
    expect(player('Away6')).toMatchObject({ dealtIn: false, position: null });
  });

  it('is not fooled by chat that looks like an action', () => {
    expect(only(hands).actions.filter((a) => a.player === 'HeroRO').map((a) => a.type)).not.toContain('fold');
  });

  it('handles a hand that ends preflop', () => {
    const hand = only(hands, 1);
    expect(hand.board).toEqual([]);
    expect(hand.hasShowdown).toBe(false);
    expect(hand.players.find((p) => p.isHero)).toMatchObject({ position: 'BB', net: 5 });
  });

  it('handles dead blinds, side pots and split pots', () => {
    const hand = only(hands, 2);
    expect(hand.pots).toEqual([
      { kind: 'total', index: 0, amount: 7510 },
      { kind: 'main', index: 0, amount: 1810 },
      { kind: 'side', index: 1, amount: 1500 },
      { kind: 'side', index: 2, amount: 4000 },
    ]);
    expect(hand.players.find((p) => p.isHero)).toMatchObject({ invested: 3000, collected: 2750, net: -250 });
    expect(hand.players.find((p) => p.name === 'BigStack')).toMatchObject({ invested: 3010 });
  });
});

it('reads Zoom, euros, dual time zones and run-it-twice', () => {
  const { hands, errors } = parseHands(fixture('zoom-run-twice.txt'));
  expect(errors).toEqual([]);
  const hand = only(hands);
  expect(hand).toMatchObject({ isZoom: true, currency: 'EUR', board: ['2c', '5d', '9h', 'Ks', '3c'], secondBoard: ['Ac', '5s', '9d', '4s', '6h'] });
  expect(hand.warnings.map((w) => w.code)).toEqual(['RUN_IT_TWICE']);
  expect(hand.players.find((p) => p.isHero)!.net).toBe(-100);
});

describe('tournament hands', () => {
  const { hands, errors } = parseHands(fixture('tournament.txt'));

  it('reads buy-in, level, bounties and antes', () => {
    expect(errors).toEqual([]);
    const hand = only(hands);
    expect(hand.tournament).toMatchObject({ id: '3700000001', buyIn: 250, bounty: 250, fee: 50, currency: 'USD', level: 'Level IV' });
    expect(hand).toMatchObject({ currency: null, ante: 10, bigBlind: 100 });
    expect(hand.players.find((p) => p.isHero)).toMatchObject({ net: 470, bounty: 250 });
    // Sitting out in a tournament still means being dealt in.
    expect(hand.players.find((p) => p.name === 'India')).toMatchObject({ dealtIn: true, position: 'BTN' });
    expect(hand.tournamentEvents).toMatchObject([
      { kind: 'bounty', player: 'HeroRO', amount: 187, currency: 'USD' },
      { kind: 'finish', player: 'Echo', place: 48, prize: null },
    ]);
  });

  it('reads heads-up play and final results', () => {
    const hand = only(hands, 1);
    expect(hand.warnings).toEqual([]);
    expect(hand.players.map((p) => p.position)).toEqual(['BB', 'BTN']);
    expect(hand.tournamentEvents).toMatchObject([
      { kind: 'bounty', player: 'Delta' },
      { kind: 'finish', player: 'HeroRO', place: 2, prize: 3140 },
      { kind: 'finish', player: 'Delta', place: 1, prize: 4410 },
    ]);
  });
});

it('reports malformed records instead of dropping them', () => {
  const { hands, skipped, errors } = parseHands(fixture('malformed.txt'));
  expect(hands).toEqual([]);
  expect(errors.map((e) => [e.code, e.handId, e.line])).toEqual([
    ['UNRECOGNIZED_TEXT', null, 1],
    ['INVALID_TIMESTAMP', '240000000302', 6],
    ['INVALID_CARD', '240000000303', 9],
    ['INCOMPLETE_HAND', '240000000304', 21],
  ]);
  expect(skipped).toEqual([{ reason: 'UNSUPPORTED_VARIANT', handId: '240000000301', line: 3 }]);
  expect(errors.every((e) => e.raw.length > 0)).toBe(true);
});

it('leaves results unknown when the accounting does not balance', () => {
  const text = fixture('cash.txt').replace('Total pot $11.85', 'Total pot $99.85');
  const hand = only(parseHands(text).hands);
  expect(hand.warnings.map((w) => w.code)).toEqual(['POT_MISMATCH']);
  expect(hand.players.every((p) => p.net === null && p.endingStack === null)).toBe(true);
});

it('gives the same result for CRLF files with a byte order mark', () => {
  const text = fixture('cash.txt');
  const crlf = parseHands('\uFEFF' + text.replace(/\n/g, '\r\n'));
  expect(crlf.hands).toEqual(parseHands(text).hands);
});

it.each([
  ["PokerStars Hand #1:  Hold'em No Limit (50/100) - 2020/01/01 1:02:03 ET", { smallBlind: '50', currency: null, tournament: null }],
  ["PokerStars Game #1: Tournament #2, Freeroll  Hold'em No Limit - Level I (10/20) - 2020/01/01 1:02:03 ET", { tournament: { isFreeroll: true, buyIn: 0 } }],
  ["PokerStars Hand #1: Tournament #2, €9.20+€0.80 EUR Hold'em Pot Limit - Match Round II, Level VI (100/200) - 2020/01/01 1:02:03 ET", { bettingType: 'pot-limit', tournament: { buyIn: 920, fee: 80, currency: 'EUR', level: 'Match Round II, Level VI' } }],
  ["PokerStars Hand #1:  Hold'em No Limit ($0.50/$1 - Ante $0.20 USD) - 2020/01/01 1:02:03 ET", { ante: '$0.20', currency: 'USD' }],
  ["PokerStars Home Game Hand #1: {Club}  Hold'em Limit ($1/$2 USD) - 2020/01/01 1:02:03 ET", { bettingType: 'fixed-limit' }],
])('header variation: %s', (line, expected) => {
  expect(parseHeader(line)).toMatchObject(expected);
});

describe('timestamps', () => {
  const iso = (text: string) => new Date(parseTimestamp(text)!.utc).toISOString();
  it('honours daylight saving time', () => {
    expect(iso('2026/07/01 12:00:00 ET')).toBe('2026-07-01T16:00:00.000Z');
    expect(iso('2026/01/01 12:00:00 ET')).toBe('2026-01-01T17:00:00.000Z');
  });
  it('flags the repeated hour, and settles it when a local time is present', () => {
    expect(parseTimestamp('2026/11/01 1:30:00 ET')!.ambiguous).toBe(true);
    expect(parseTimestamp('2026/11/01 7:30:00 CET [2026/11/01 1:30:00 ET]')).toEqual({
      utc: Date.UTC(2026, 10, 1, 6, 30),
      ambiguous: false,
    });
  });
  it('rejects unknown zones', () => expect(parseTimestamp('2026/11/01 1:30:00 XYZ')).toBeNull());
});

it('names positions at a full table', () => {
  const map = assignPositions([1, 2, 3, 4, 5, 6, 7, 8, 9], 1, 2, 3);
  expect([...map.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p)).toEqual([
    'BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO',
  ]);
});

it('takes only the user\'s own result from a tournament summary', () => {
  expect(parseTournamentSummary(fixture('tournament-summary.txt'))).toMatchObject({
    tournamentId: '3700000002',
    buyIn: 91,
    fee: 9,
    entrants: 45,
    prizePool: 4095,
    heroPlace: 3,
    heroPrize: 670,
  });
});
