import { pageSchema, type Page, type PageQuery, type TournamentSummary } from '@pokervision/shared';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './client';
import { hands, tournamentEvents, tournamentParticipations, tournaments } from './schema';

/** Records the user's own result from a PokerStars tournament summary file. */
export function applyTournamentSummary(db: Db, s: TournamentSummary): void {
  const summary = { entrants: s.entrants, prizePool: s.prizePool, summaryPlace: s.heroPlace, summaryPrize: s.heroPrize, summaryRaw: s.raw };
  db.insert(tournaments)
    .values({ psTournamentId: s.tournamentId, buyIn: s.buyIn, bounty: s.bounty, fee: s.fee, currency: s.currency, ...summary })
    .onConflictDoUpdate({
      target: tournaments.psTournamentId,
      set: {
        ...summary,
        buyIn: sql`coalesce(buy_in, excluded.buy_in)`,
        bounty: sql`coalesce(bounty, excluded.bounty)`,
        fee: sql`coalesce(fee, excluded.fee)`,
        currency: sql`coalesce(currency, excluded.currency)`,
      },
    })
    .run();
}

/**
 * Recomputes participations from hands, stated events and summaries.
 * A tournament counts as finished only when one of those sources says so.
 */
export function rebuildParticipations(db: Db): void {
  const played = db
    .select({
      tournamentId: hands.tournamentId,
      firstHandAt: sql<number>`min(${hands.playedAt})`,
      lastHandAt: sql<number>`max(${hands.playedAt})`,
      handCount: sql<number>`count(*)`,
      tableCount: sql<number>`count(distinct ${hands.tableName})`,
    })
    .from(hands)
    .where(eq(hands.format, 'tournament'))
    .groupBy(hands.tournamentId)
    .all();
  const events = db
    .select({ event: tournamentEvents, at: hands.playedAt })
    .from(tournamentEvents)
    .innerJoin(hands, eq(hands.id, tournamentEvents.handId))
    .orderBy(asc(hands.playedAt), asc(tournamentEvents.id))
    .all();
  const eventsOf = Map.groupBy(events, (e) => e.event.tournamentId);
  const all = new Map(db.select().from(tournaments).all().map((t) => [t.id, t]));

  db.transaction((tx) => {
    tx.delete(tournamentParticipations).run();
    for (const p of played) {
      const t = all.get(p.tournamentId!)!;
      const own = eventsOf.get(t.id) ?? [];
      const finishes = own.filter((e) => e.event.kind === 'finish');
      const lastFinish = finishes.at(-1);
      // An elimination followed by more hands was a re-entry, not the final result.
      const finished = lastFinish && lastFinish.at >= p.lastHandAt ? lastFinish.event : null;
      const entries = 1 + finishes.filter((e) => e.at < p.lastHandAt).length;
      const isFinished = finished !== null || t.summaryPlace !== null;

      // Hand histories state the prize whenever there is one, so none stated means none won.
      const prize = finished ? (finished.amount ?? t.summaryPrize ?? 0) : t.summaryPrize;
      const bounties = own.filter((e) => e.event.kind === 'bounty').reduce((sum, e) => sum + (e.event.amount ?? 0), 0);
      const rebuys = own.filter((e) => e.event.kind === 'rebuy' || e.event.kind === 'addon');
      const cost =
        t.buyIn === null || rebuys.some((e) => e.event.amount === null)
          ? null
          : (t.buyIn + (t.bounty ?? 0) + (t.fee ?? 0)) * entries + rebuys.reduce((sum, e) => sum + e.event.amount!, 0);

      tx.insert(tournamentParticipations)
        .values({
          ...p,
          tournamentId: t.id,
          entries,
          status: isFinished ? 'finished' : 'unknown',
          place: finished?.place ?? t.summaryPlace,
          prize: isFinished ? prize : null,
          bounties,
          cost,
          net: isFinished && prize !== null && cost !== null ? prize + bounties - cost : null,
        })
        .run();
      const currency = own.find((e) => e.event.currency)?.event.currency;
      if (t.currency === null && currency) tx.update(tournaments).set({ currency }).where(eq(tournaments.id, t.id)).run();
    }
  });
}

const select = (db: Db) =>
  db
    .select({
      id: tournaments.id,
      psTournamentId: tournaments.psTournamentId,
      name: tournaments.name,
      buyIn: tournaments.buyIn,
      bounty: tournaments.bounty,
      fee: tournaments.fee,
      currency: tournaments.currency,
      isFreeroll: tournaments.isFreeroll,
      entrants: tournaments.entrants,
      prizePool: tournaments.prizePool,
      firstHandAt: sql<number>`${tournamentParticipations.firstHandAt}`,
      lastHandAt: sql<number>`${tournamentParticipations.lastHandAt}`,
      handCount: tournamentParticipations.handCount,
      tableCount: tournamentParticipations.tableCount,
      entries: tournamentParticipations.entries,
      status: tournamentParticipations.status,
      place: tournamentParticipations.place,
      prize: tournamentParticipations.prize,
      bounties: tournamentParticipations.bounties,
      cost: tournamentParticipations.cost,
      net: tournamentParticipations.net,
    })
    .from(tournamentParticipations)
    .innerJoin(tournaments, eq(tournaments.id, tournamentParticipations.tournamentId));

export type TournamentRow = ReturnType<ReturnType<typeof select>['all']>[number];

export function listTournaments(db: Db, input: PageQuery): Page<TournamentRow> {
  const { page, pageSize } = pageSchema.parse(input);
  return {
    rows: select(db).orderBy(desc(tournamentParticipations.lastHandAt)).limit(pageSize).offset(page * pageSize).all(),
    total: db.select({ n: sql<number>`count(*)` }).from(tournamentParticipations).get()!.n,
  };
}

export const getTournament = (db: Db, id: number): TournamentRow | null => select(db).where(eq(tournaments.id, id)).get() ?? null;
export const getTournaments = (db: Db, ids: number[]): TournamentRow[] => select(db).where(inArray(tournaments.id, ids)).all();
