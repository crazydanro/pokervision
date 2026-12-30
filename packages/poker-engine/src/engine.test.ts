import type { ParsedHand } from '@pokervision/shared';
import { describe, expect, it } from 'vitest';
import { buildReplay, evaluateHand } from './index';

const rank = (text: string) => evaluateHand(text.split(' '))!;

describe('evaluateHand', () => {
  it.each([
    ['As Ks Qs Js Ts 2c 3d', 'Straight flush'],
    ['5s 4s 3s 2s As Kd Kc', 'Straight flush'],
    ['9c 9d 9h 9s 2c 2d 2h', 'Four of a kind'],
    ['9c 9d 9h 2s 2c 3d 3h', 'Full house'],
    ['As 9s 7s 4s 2s Ac Ad', 'Flush'],
    ['Ac 2d 3h 4s 5c Kd Kh', 'Straight'],
    ['9c 9d 9h As Kc 3d 2h', 'Three of a kind'],
    ['9c 9d 8h 8s 7c 7d 2h', 'Two pair'],
    ['9c 9d 8h 6s 4c 3d 2h', 'Pair'],
    ['Ac Jd 9h 7s 4c 3d 2h', 'High card'],
  ])('%s is %s', (cards, category) => expect(rank(cards).category).toBe(category));

  it('orders hands by category, then by kicker', () => {
    const ordered = [
      'Kc Jd 9h 7s 4c', 'Ac Jd 9h 7s 4c', '2c 2d 9h 7s 4c', '2c 2d Ah 7s 4c', '3c 3d 2h 2s 4c', '2c 2d 2h 7s 4c',
      'Ac 2d 3h 4s 5c', '2c 3d 4h 5s 6c', '7c 5c 4c 3c 2c', '2c 2d 2h 3s 3c', '2c 2d 2h 2s 3c', 'Ac 2c 3c 4c 5c',
    ].map((c) => rank(c).score);
    expect(ordered).toEqual([...ordered].sort((a, b) => a - b));
    expect(new Set(ordered).size).toBe(ordered.length);
  });

  it('ties when the board plays', () => {
    expect(rank('2c 3d As Ks Qs Js Ts').score).toBe(rank('4h 5h As Ks Qs Js Ts').score);
  });

  it('never guesses with fewer than five cards', () => expect(evaluateHand(['As', 'Ad', 'Ah', 'Ac'])).toBeNull());
});

it('deals out the remaining board after an all-in and hides cards until they are shown', () => {
  const player = (seat: number, name: string, isHero: boolean) => ({
    seat, name, isHero, dealtIn: true, position: null, startingStack: 100, endingStack: null, bounty: null,
    cards: isHero ? ['As', 'Ad'] : ['Kh', 'Kd'], cardSource: isHero ? ('dealt' as const) : ('shown' as const),
    invested: 100, collected: 0, net: null,
  });
  const action = (p: string, type: string, amount: number, street = 'preflop', more = {}) => ({
    player: p, type, amount, street, toAmount: null, allIn: type === 'bet' || type === 'call', ...more,
  });
  const steps = buildReplay({
    currency: null,
    board: ['2c', '3d', '4h', '8s', 'Tc'],
    secondBoard: null,
    players: [player(1, 'Hero', true), player(2, 'V', false)],
    actions: [
      action('Hero', 'bet', 100),
      action('V', 'call', 100),
      action('V', 'show', 0, 'showdown', { cards: ['Kh', 'Kd'] }),
      action('Hero', 'collect', 200, 'showdown'),
    ],
  } as unknown as ParsedHand);
  expect(steps.map((s) => s.board.length)).toEqual([0, 0, 0, 3, 4, 5, 5, 5]);
  expect(steps.map((s) => s.players[1]!.cards !== null)).toEqual([false, false, false, false, false, false, true, true]);
  expect(steps.at(-1)).toMatchObject({ pot: 0, players: [{ stack: 200, ranking: 'Pair of Aces' }, { stack: 0 }] });
});
