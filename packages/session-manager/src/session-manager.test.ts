import { expect, it } from 'vitest';
import { groupSessions, matchSessions } from './index';

const at = (...minutes: number[]) => minutes.map((m, i) => ({ id: i + 1, playedAt: m * 60_000 }));
const ids = (groups: { handIds: number[] }[]) => groups.map((g) => g.handIds);

it('splits only when the gap is longer than the threshold', () => {
  expect(ids(groupSessions(at(0, 30, 61), 30))).toEqual([[1, 2], [3]]);
  expect(ids(groupSessions(at(0, 30, 61), 31))).toEqual([[1, 2, 3]]);
  expect(groupSessions([], 30)).toEqual([]);
});

it('applies breaks and joins, and lets the later correction win', () => {
  const hands = at(0, 1, 2, 100, 101);
  expect(ids(groupSessions(hands, 30, [{ kind: 'break', handId: 2 }]))).toEqual([[1], [2, 3], [4, 5]]);
  const join = { kind: 'join', fromHandId: 3, handId: 4 } as const;
  expect(ids(groupSessions(hands, 30, [join]))).toEqual([[1, 2, 3, 4, 5]]);
  expect(ids(groupSessions(hands, 30, [join, { kind: 'break', handId: 4 }]))).toEqual([[1, 2, 3], [4, 5]]);
});

it('keeps a manual merge when a hand is later imported into the gap', () => {
  const hands = [{ id: 1, playedAt: 0 }, { id: 9, playedAt: 50 * 60_000 }, { id: 2, playedAt: 100 * 60_000 }];
  expect(ids(groupSessions(hands, 30, [{ kind: 'join', fromHandId: 1, handId: 2 }]))).toEqual([[1, 9, 2]]);
});

it('keeps session identity across rebuilds', () => {
  const groups = groupSessions(at(0, 1, 2, 100, 200), 30);
  const current = new Map([[1, 7], [2, 7], [3, 7], [4, 7]]);
  expect(matchSessions(groups, current)).toEqual([7, null, null]);
  // Two old sessions merged into one: the larger one survives.
  expect(matchSessions(groupSessions(at(0, 1, 2), 30), new Map([[1, 3], [2, 4], [3, 4]]))).toEqual([4]);
});
