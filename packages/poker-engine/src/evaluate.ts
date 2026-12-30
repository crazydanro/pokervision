import { RANKS, type Card } from '@pokervision/shared';

const CATEGORIES = [
  'High card',
  'Pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Flush',
  'Full house',
  'Four of a kind',
  'Straight flush',
] as const;
export type HandCategory = (typeof CATEGORIES)[number];

export interface HandRank {
  category: HandCategory;
  /** Comparable strength: higher wins, equal ties. */
  score: number;
  description: string;
}

const NAMES = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];
const plural = (rank: number) => (NAMES[rank] === 'Six' ? 'Sixes' : `${NAMES[rank]}s`);

/** Highest card of the best straight, or -1. Ranks are 0 (two) to 12 (ace). */
function straightHigh(ranks: Set<number>): number {
  for (let high = 12; high >= 3; high--) {
    const run = [high, high - 1, high - 2, high - 3, high === 3 ? 12 : high - 4];
    if (run.every((r) => ranks.has(r))) return high;
  }
  return -1;
}

/** Ranks the best five-card hand from five to seven cards. Returns null with fewer than five. */
export function evaluateHand(cards: readonly Card[]): HandRank | null {
  if (cards.length < 5 || cards.length > 7) return null;
  const parsed = cards.map((c) => ({ rank: RANKS.indexOf(c[0]!), suit: c[1]! }));

  const counts = new Map<number, number>();
  for (const { rank } of parsed) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const descending = [...counts.keys()].sort((a, b) => b - a);
  const kickers = (exclude: number[], n: number) => descending.filter((r) => !exclude.includes(r)).slice(0, n);

  const make = (category: number, ranks: number[], description: string): HandRank => ({
    category: CATEGORIES[category]!,
    score: [category, ...Array.from({ length: 5 }, (_, i) => ranks[i] ?? 0)].reduce((s, r) => s * 13 + r, 0),
    description,
  });

  const flushSuit = ['c', 'd', 'h', 's'].find((s) => parsed.filter((p) => p.suit === s).length >= 5);
  const flushRanks = parsed.filter((p) => p.suit === flushSuit).map((p) => p.rank).sort((a, b) => b - a);
  if (flushSuit) {
    const high = straightHigh(new Set(flushRanks));
    if (high >= 0) return make(8, [high], high === 12 ? 'Royal flush' : `Straight flush, ${NAMES[high]} high`);
  }
  const [first, second] = groups as [[number, number], [number, number]];
  if (first[1] === 4) return make(7, [first[0], ...kickers([first[0]], 1)], `Four of a kind, ${plural(first[0])}`);
  if (first[1] === 3 && second[1] >= 2) {
    return make(6, [first[0], second[0]], `Full house, ${plural(first[0])} full of ${plural(second[0])}`);
  }
  if (flushSuit) return make(5, flushRanks.slice(0, 5), `Flush, ${NAMES[flushRanks[0]!]} high`);
  const straight = straightHigh(new Set(descending));
  if (straight >= 0) return make(4, [straight], `Straight, ${NAMES[straight]} high`);
  if (first[1] === 3) return make(3, [first[0], ...kickers([first[0]], 2)], `Three of a kind, ${plural(first[0])}`);
  if (first[1] === 2 && second[1] === 2) {
    return make(2, [first[0], second[0], ...kickers([first[0], second[0]], 1)], `Two pair, ${plural(first[0])} and ${plural(second[0])}`);
  }
  if (first[1] === 2) return make(1, [first[0], ...kickers([first[0]], 3)], `Pair of ${plural(first[0])}`);
  return make(0, descending.slice(0, 5), `${NAMES[descending[0]!]} high`);
}
