import type { HandAction, ParsedHand } from '@pokervision/shared';

/**
 * What the user did in one hand, as countable flags. Only the user is measured:
 * PokerVision deliberately builds no statistics about other players.
 */
export interface HeroFacts {
  /** The user had at least one preflop decision, so walks do not dilute the rates. */
  preflopDecision: boolean;
  vpip: boolean;
  pfr: boolean;
  threeBetChance: boolean;
  threeBet: boolean;
  sawFlop: boolean;
  cBetChance: boolean;
  cBet: boolean;
  wentToShowdown: boolean;
  wonAtShowdown: boolean;
  postflopAggressive: number;
  postflopCalls: number;
}

const DECISIONS = new Set<HandAction['type']>(['fold', 'check', 'call', 'bet', 'raise']);

export function heroFacts(hand: ParsedHand): HeroFacts {
  const decisions = hand.actions.filter((a) => DECISIONS.has(a.type));
  const preflop = decisions.filter((a) => a.street === 'preflop');
  const mine = (a: HandAction) => a.player === hand.hero;
  const folded = decisions.find((a) => mine(a) && a.type === 'fold');

  let raises = 0;
  let threeBetChance = false;
  let threeBet = false;
  for (const a of preflop) {
    if (mine(a) && raises === 1 && !threeBetChance && !preflop.slice(0, preflop.indexOf(a)).some((b) => mine(b) && b.type === 'raise')) {
      threeBetChance = true;
      threeBet = a.type === 'raise';
    }
    if (a.type === 'raise') raises++;
  }

  const sawFlop = hand.board.length >= 3 && folded?.street !== 'preflop';
  const flop = decisions.filter((a) => a.street === 'flop');
  const myFlop = flop.findIndex(mine);
  const lastRaiser = preflop.findLast((a) => a.type === 'raise')?.player;
  const cBetChance = lastRaiser === hand.hero && myFlop !== -1 && !flop.slice(0, myFlop).some((a) => a.type === 'bet');
  const wentToShowdown = sawFlop && hand.hasShowdown && !folded;
  const postflop = decisions.filter((a) => mine(a) && a.street !== 'preflop');

  return {
    preflopDecision: preflop.some(mine),
    vpip: preflop.some((a) => mine(a) && ['call', 'bet', 'raise'].includes(a.type)),
    pfr: preflop.some((a) => mine(a) && a.type === 'raise'),
    threeBetChance,
    threeBet,
    sawFlop,
    cBetChance,
    cBet: cBetChance && flop[myFlop]!.type === 'bet',
    wentToShowdown,
    wonAtShowdown: wentToShowdown && hand.players.some((p) => p.isHero && p.collected > 0),
    postflopAggressive: postflop.filter((a) => a.type === 'bet' || a.type === 'raise').length,
    postflopCalls: postflop.filter((a) => a.type === 'call').length,
  };
}

/** Sums of HeroFacts over a set of hands. */
export type FactTotals = Record<keyof HeroFacts, number>;

export interface HeroRates {
  vpip: number | null;
  pfr: number | null;
  threeBet: number | null;
  cBet: number | null;
  wentToShowdown: number | null;
  wonAtShowdown: number | null;
  aggressionFactor: number | null;
}

const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : null);

/** Rates are null, not zero, when there was never an opportunity. */
export function heroRates(t: FactTotals): HeroRates {
  return {
    vpip: ratio(t.vpip, t.preflopDecision),
    pfr: ratio(t.pfr, t.preflopDecision),
    threeBet: ratio(t.threeBet, t.threeBetChance),
    cBet: ratio(t.cBet, t.cBetChance),
    wentToShowdown: ratio(t.wentToShowdown, t.sawFlop),
    wonAtShowdown: ratio(t.wonAtShowdown, t.wentToShowdown),
    aggressionFactor: ratio(t.postflopAggressive, t.postflopCalls),
  };
}
