import type { HandFilter, Position } from '@pokervision/shared';
import { heroRates, type FactTotals, type HeroRates } from '@pokervision/statistics';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from './client';
import { handConditions, PLAY_ORDER } from './hands';
import { cashGames, hands } from './schema';

const total = (column: SQL | (typeof hands)[keyof FactTotals]) => sql<number>`coalesce(sum(${column}), 0)`;

const totals = {
  hands: sql<number>`count(*)`,
  net: total(sql`${hands.heroNet}`),
  /** Result in big blinds, over hands with a known result. */
  netBigBlinds: total(sql`${hands.heroNet} * 1.0 / ${hands.bigBlind}`),
  knownResults: sql<number>`count(${hands.heroNet})`,
  preflopDecision: total(hands.preflopDecision),
  vpip: total(hands.vpip),
  pfr: total(hands.pfr),
  threeBetChance: total(hands.threeBetChance),
  threeBet: total(hands.threeBet),
  sawFlop: total(hands.sawFlop),
  cBetChance: total(hands.cBetChance),
  cBet: total(hands.cBet),
  wentToShowdown: total(hands.wentToShowdown),
  wonAtShowdown: total(hands.wonAtShowdown),
  postflopAggressive: total(hands.postflopAggressive),
  postflopCalls: total(hands.postflopCalls),
};

export interface StatLine {
  hands: number;
  net: number;
  unknownResults: number;
  /** Big blinds won per 100 hands. */
  bbPer100: number | null;
  rates: HeroRates;
}

type Totals = FactTotals & { hands: number; net: number; netBigBlinds: number; knownResults: number };

const toLine = (t: Totals): StatLine => ({
  hands: t.hands,
  net: t.net,
  unknownResults: t.hands - t.knownResults,
  bbPer100: t.knownResults > 0 ? (t.netBigBlinds / t.knownResults) * 100 : null,
  rates: heroRates(t),
});

export interface Analysis {
  overall: StatLine;
  byPosition: (StatLine & { position: Position | null })[];
  byStakes: (StatLine & { cashGameId: number; smallBlind: number; bigBlind: number; currency: string | null })[];
}

/** Statistics on the user's own play. No other player is ever aggregated. */
export function analyze(db: Db, filter: HandFilter): Analysis {
  const where = handConditions(filter);
  return {
    overall: toLine(db.select(totals).from(hands).where(where).get()!),
    byPosition: db
      .select({ position: hands.heroPosition, ...totals })
      .from(hands)
      .where(where)
      .groupBy(hands.heroPosition)
      .all()
      .map(({ position, ...t }) => ({ position, ...toLine(t) })),
    byStakes: db
      .select({ cashGameId: cashGames.id, smallBlind: cashGames.smallBlind, bigBlind: cashGames.bigBlind, currency: cashGames.currency, ...totals })
      .from(hands)
      .innerJoin(cashGames, eq(cashGames.id, hands.cashGameId))
      .where(where)
      .groupBy(cashGames.id)
      .orderBy(asc(cashGames.currency), asc(cashGames.bigBlind))
      .all()
      .map(({ cashGameId, smallBlind, bigBlind, currency, ...t }) => ({ cashGameId, smallBlind, bigBlind, currency, ...toLine(t) })),
  };
}

export interface ResultPoint {
  hand: number;
  playedAt: number;
  net: number;
}

export interface ResultSeries {
  currency: string;
  hands: number;
  net: number;
  points: ResultPoint[];
}

/** Running real-money cash result, one series per currency, thinned to at most `maxPoints` points. */
export function cashResultSeries(db: Db, filter: HandFilter, maxPoints = 400): ResultSeries[] {
  const rows = db
    .select({ currency: cashGames.currency, playedAt: hands.playedAt, net: hands.heroNet })
    .from(hands)
    .innerJoin(cashGames, eq(cashGames.id, hands.cashGameId))
    .where(and(handConditions({ ...filter, format: 'cash' }), sql`${cashGames.currency} is not null`, sql`${hands.heroNet} is not null`))
    .orderBy(...PLAY_ORDER)
    .all();
  return [...Map.groupBy(rows, (r) => r.currency!)].map(([currency, list]) => {
    const step = Math.max(1, Math.ceil(list.length / maxPoints));
    let net = 0;
    const points: ResultPoint[] = [{ hand: 0, playedAt: list[0]!.playedAt, net: 0 }];
    list.forEach((r, i) => {
      net += r.net!;
      if ((i + 1) % step === 0 || i === list.length - 1) points.push({ hand: i + 1, playedAt: r.playedAt, net });
    });
    return { currency, hands: list.length, net, points };
  }).sort((a, b) => b.hands - a.hands);
}

export const listCashGames = (db: Db) =>
  db
    .select({ id: cashGames.id, smallBlind: cashGames.smallBlind, bigBlind: cashGames.bigBlind, currency: cashGames.currency })
    .from(cashGames)
    .orderBy(asc(cashGames.currency), asc(cashGames.bigBlind))
    .all();
export type CashGameRow = ReturnType<typeof listCashGames>[number];
