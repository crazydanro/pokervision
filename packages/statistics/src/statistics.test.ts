import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parseHands } from '@pokervision/hand-history-parser';
import { heroFacts, heroRates } from './index';

const load = (name: string) =>
  parseHands(readFileSync(new URL(`../../../tests/fixtures/${name}`, import.meta.url), 'utf8')).hands.map(heroFacts);

it('derives the user\'s decisions from a hand', () => {
  const [threeBetPot, walk, allIn] = load('cash.txt');
  expect(threeBetPot).toEqual({
    preflopDecision: true, vpip: true, pfr: true, threeBetChance: true, threeBet: true, sawFlop: true,
    cBetChance: true, cBet: true, wentToShowdown: true, wonAtShowdown: true, postflopAggressive: 2, postflopCalls: 0,
  });
  expect(walk).toMatchObject({ preflopDecision: false, vpip: false, sawFlop: false });
  // Facing two raises is a four-bet spot, not a three-bet one.
  expect(allIn).toMatchObject({ threeBetChance: false, pfr: true, cBetChance: false, wentToShowdown: true });
});

it('reports unknown rates as null', () => {
  const zero = Object.fromEntries(Object.keys(load('cash.txt')[0]!).map((k) => [k, 0]));
  expect(Object.values(heroRates(zero as never)).every((v) => v === null)).toBe(true);
});
