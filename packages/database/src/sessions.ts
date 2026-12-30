import { groupSessions, isSessionOpen, matchSessions, type SessionCorrection } from '@pokervision/session-manager';
import { pageSchema, type Page, type PageQuery } from '@pokervision/shared';
import { asc, desc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import type { Db } from './client';
import { PLAY_ORDER } from './hands';
import { cashGames, cashTableSessions, hands, playingSessions, sessionCorrections, sessionHands } from './schema';
import { getTournaments, type TournamentRow } from './tournaments';

/**
 * Recomputes every session from hand timestamps, the inactivity threshold and the
 * user's corrections. The outcome does not depend on the order files were imported in.
 */
export function rebuildSessions(db: Db, gapMinutes: number): void {
  const timeline = db.select({ id: hands.id, playedAt: hands.playedAt }).from(hands).orderBy(...PLAY_ORDER).all();
  const corrections = db.select().from(sessionCorrections).orderBy(asc(sessionCorrections.id)).all() as SessionCorrection[];
  const groups = groupSessions(timeline, gapMinutes, corrections);
  const current = new Map(db.select().from(sessionHands).all().map((r) => [r.handId, r.sessionId]));
  const matches = matchSessions(groups, current);

  db.transaction((tx) => {
    const assign = tx
      .insert(sessionHands)
      .values({ handId: sql.placeholder('handId'), sessionId: sql.placeholder('sessionId') })
      .onConflictDoUpdate({ target: sessionHands.handId, set: { sessionId: sql`excluded.session_id` } })
      .prepare();
    groups.forEach((group, i) => {
      const values = { startedAt: group.startedAt, endedAt: group.endedAt, handCount: group.handIds.length };
      let id = matches[i];
      if (id == null) id = tx.insert(playingSessions).values(values).returning({ id: playingSessions.id }).get().id;
      else tx.update(playingSessions).set(values).where(eq(playingSessions.id, id)).run();
      for (const handId of group.handIds) if (current.get(handId) !== id) assign.run({ handId, sessionId: id });
    });
    tx.run(sql`delete from playing_sessions where id not in (select session_id from session_hands)`);
    tx.run(sql`delete from cash_table_sessions`);
    tx.run(sql`
      insert into cash_table_sessions (session_id, cash_game_id, table_name, started_at, ended_at, hand_count, net, unknown_results)
      select sh.session_id, h.cash_game_id, h.table_name, min(h.played_at), max(h.played_at), count(*),
             coalesce(sum(h.hero_net), 0), sum(h.hero_net is null)
      from hands h join session_hands sh on sh.hand_id = h.id
      where h.format = 'cash'
      group by sh.session_id, h.cash_game_id, h.table_name`);
  });
}

export interface MoneyResult {
  /** Null for play money. */
  currency: string | null;
  net: number;
  hands: number;
  /** Hands or tournaments whose result is not known, and so not included in `net`. */
  unknown: number;
}

export interface SessionSummary {
  id: number;
  name: string | null;
  startedAt: number;
  endedAt: number;
  isOpen: boolean;
  handCount: number;
  cashHands: number;
  tournamentHands: number;
  tableCount: number;
  stakes: { cashGameId: number; smallBlind: number; bigBlind: number; currency: string | null }[];
  cashResults: MoneyResult[];
  /** Tournaments whose last imported hand is in this session. Each result counts in one session only. */
  tournamentResults: MoneyResult[];
  tournamentIds: number[];
}

type SessionRow = typeof playingSessions.$inferSelect;

function sumBy<T>(items: T[], currency: (t: T) => string | null, net: (t: T) => number | null, count: (t: T) => number, unknown: (t: T) => number): MoneyResult[] {
  return [...Map.groupBy(items, currency)].map(([key, list]) => ({
    currency: key,
    net: list.reduce((s, t) => s + (net(t) ?? 0), 0),
    hands: list.reduce((s, t) => s + count(t), 0),
    unknown: list.reduce((s, t) => s + unknown(t), 0),
  }));
}

function summarize(db: Db, rows: SessionRow[], gapMinutes: number, now: number): SessionSummary[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const tables = Map.groupBy(
    db
      .select({ table: cashTableSessions, game: cashGames })
      .from(cashTableSessions)
      .innerJoin(cashGames, eq(cashGames.id, cashTableSessions.cashGameId))
      .where(inArray(cashTableSessions.sessionId, ids))
      .all(),
    (r) => r.table.sessionId,
  );
  const played = db
    .select({
      sessionId: sessionHands.sessionId,
      tournamentId: sql<number>`${hands.tournamentId}`,
      hands: sql<number>`count(*)`,
      tables: sql<number>`count(distinct ${hands.tableName})`,
      lastHandAt: sql<number>`max(${hands.playedAt})`,
    })
    .from(sessionHands)
    .innerJoin(hands, eq(hands.id, sessionHands.handId))
    .where(sql`${inArray(sessionHands.sessionId, ids)} and ${hands.format} = 'tournament'`)
    .groupBy(sessionHands.sessionId, hands.tournamentId)
    .all();
  const details = new Map(getTournaments(db, [...new Set(played.map((p) => p.tournamentId))]).map((t) => [t.id, t]));
  const tournamentsOf = Map.groupBy(played, (p) => p.sessionId);

  return rows.map((row) => {
    const cash = tables.get(row.id) ?? [];
    const own = tournamentsOf.get(row.id) ?? [];
    const ended = own
      .map((p) => ({ ...details.get(p.tournamentId)!, sessionHandsAt: p.lastHandAt }))
      .filter((t) => t.lastHandAt === t.sessionHandsAt);
    const games = new Map(cash.map((c) => [c.game.id, c.game]));
    return {
      id: row.id,
      name: row.name,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      isOpen: isSessionOpen(row.endedAt, gapMinutes, now),
      handCount: row.handCount,
      cashHands: cash.reduce((s, c) => s + c.table.handCount, 0),
      tournamentHands: own.reduce((s, t) => s + t.hands, 0),
      tableCount: cash.length + own.reduce((s, t) => s + t.tables, 0),
      stakes: [...games.values()]
        .sort((a, b) => a.bigBlind - b.bigBlind)
        .map((g) => ({ cashGameId: g.id, smallBlind: g.smallBlind, bigBlind: g.bigBlind, currency: g.currency })),
      cashResults: sumBy(cash, (c) => c.game.currency, (c) => c.table.net, (c) => c.table.handCount, (c) => c.table.unknownResults),
      tournamentResults: sumBy(ended, (t) => t.currency, (t) => t.net, () => 1, (t) => (t.net === null ? 1 : 0)),
      tournamentIds: own.map((t) => t.tournamentId),
    };
  });
}

export function listSessions(db: Db, input: PageQuery, gapMinutes: number, now = Date.now()): Page<SessionSummary> {
  const { page, pageSize } = pageSchema.parse(input);
  const rows = db.select().from(playingSessions).orderBy(desc(playingSessions.startedAt), desc(playingSessions.id)).limit(pageSize).offset(page * pageSize).all();
  return {
    rows: summarize(db, rows, gapMinutes, now),
    total: db.select({ n: sql<number>`count(*)` }).from(playingSessions).get()!.n,
  };
}

export interface SessionDetail extends SessionSummary {
  tables: { id: number; tableName: string; cashGameId: number; smallBlind: number; bigBlind: number; currency: string | null; startedAt: number; endedAt: number; handCount: number; net: number; unknownResults: number }[];
  tournaments: TournamentRow[];
  previousId: number | null;
  nextId: number | null;
}

export function getSession(db: Db, id: number, gapMinutes: number, now = Date.now()): SessionDetail | null {
  const row = db.select().from(playingSessions).where(eq(playingSessions.id, id)).get();
  if (!row) return null;
  const summary = summarize(db, [row], gapMinutes, now)[0]!;
  const tables = db
    .select({ t: cashTableSessions, g: cashGames })
    .from(cashTableSessions)
    .innerJoin(cashGames, eq(cashGames.id, cashTableSessions.cashGameId))
    .where(eq(cashTableSessions.sessionId, id))
    .orderBy(asc(cashTableSessions.startedAt))
    .all()
    .map(({ t, g }) => ({ ...t, smallBlind: g.smallBlind, bigBlind: g.bigBlind, currency: g.currency }));
  const neighbour = (before: boolean) =>
    db
      .select({ id: playingSessions.id })
      .from(playingSessions)
      .where(before ? lt(playingSessions.startedAt, row.startedAt) : gt(playingSessions.startedAt, row.startedAt))
      .orderBy(before ? desc(playingSessions.startedAt) : asc(playingSessions.startedAt))
      .get()?.id ?? null;
  return {
    ...summary,
    tables,
    tournaments: getTournaments(db, summary.tournamentIds),
    previousId: neighbour(true),
    nextId: neighbour(false),
  };
}

export function renameSession(db: Db, id: number, name: string | null): void {
  db.update(playingSessions).set({ name: name?.trim() || null }).where(eq(playingSessions.id, id)).run();
}

const orderedHandIds = (db: Db, sessionId: number) =>
  db
    .select({ id: hands.id })
    .from(sessionHands)
    .innerJoin(hands, eq(hands.id, sessionHands.handId))
    .where(eq(sessionHands.sessionId, sessionId))
    .orderBy(...PLAY_ORDER)
    .all()
    .map((h) => h.id);

export class SessionEditError extends Error {}

function correct(db: Db, gapMinutes: number, corrections: SessionCorrection[]): void {
  db.transaction((tx) => {
    const createdAt = Date.now();
    tx.insert(sessionCorrections).values(corrections.map((c) => ({ ...c, createdAt }))).run();
    rebuildSessions(tx as unknown as Db, gapMinutes);
  });
}

/** Starts a new session at the given hand. */
export function splitSession(db: Db, handId: number, gapMinutes: number): void {
  const session = db.select().from(sessionHands).where(eq(sessionHands.handId, handId)).get();
  if (!session) throw new SessionEditError('This hand no longer exists');
  if (orderedHandIds(db, session.sessionId)[0] === handId) throw new SessionEditError('The session already starts at this hand');
  correct(db, gapMinutes, [{ kind: 'break', handId }]);
}

/** Merges the sessions into one, including any session that lies between them. */
export function mergeSessions(db: Db, ids: number[], gapMinutes: number): void {
  const rows = db.select().from(playingSessions).where(inArray(playingSessions.id, ids)).orderBy(asc(playingSessions.startedAt), asc(playingSessions.id)).all();
  if (rows.length < 2) throw new SessionEditError('Choose at least two sessions to merge');
  const fromHandId = orderedHandIds(db, rows[0]!.id)[0]!;
  const handId = orderedHandIds(db, rows.at(-1)!.id)[0]!;
  correct(db, gapMinutes, [{ kind: 'join', fromHandId, handId }]);
}

/**
 * Moves the boundary between a session and its neighbour to the given hand.
 * "start" makes the session begin at the hand, handing earlier hands to the previous
 * session. "end" makes it finish with the hand, handing later hands to the next one.
 */
export function moveSessionBoundary(db: Db, handId: number, edge: 'start' | 'end', gapMinutes: number): void {
  const session = db.select().from(sessionHands).where(eq(sessionHands.handId, handId)).get();
  if (!session) throw new SessionEditError('This hand no longer exists');
  const own = orderedHandIds(db, session.sessionId);
  const { previousId, nextId } = getSession(db, session.sessionId, gapMinutes)!;
  if (edge === 'start') {
    if (previousId === null) throw new SessionEditError('There is no earlier session to move hands to');
    if (own[0] === handId) throw new SessionEditError('The session already starts at this hand');
    correct(db, gapMinutes, [
      { kind: 'join', fromHandId: orderedHandIds(db, previousId).at(-1)!, handId: own[0]! },
      { kind: 'break', handId },
    ]);
  } else {
    if (nextId === null) throw new SessionEditError('There is no later session to move hands to');
    const following = own[own.indexOf(handId) + 1];
    if (following === undefined) throw new SessionEditError('The session already ends at this hand');
    correct(db, gapMinutes, [
      { kind: 'join', fromHandId: own.at(-1)!, handId: orderedHandIds(db, nextId)[0]! },
      { kind: 'break', handId: following },
    ]);
  }
}

/** Removes every manual correction and returns to purely automatic grouping. Names are kept. */
export function resetCorrections(db: Db, gapMinutes: number): void {
  db.delete(sessionCorrections).run();
  rebuildSessions(db, gapMinutes);
}

export const countCorrections = (db: Db) => db.select({ n: sql<number>`count(*)` }).from(sessionCorrections).get()!.n;
