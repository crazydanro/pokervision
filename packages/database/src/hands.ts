import { handQuerySchema, type HandFilter, type HandQuery, type Page, type ParsedHand } from '@pokervision/shared';
import { heroFacts } from '@pokervision/statistics';
import { and, asc, desc, eq, gt, gte, inArray, like, lt, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from './client';
import {
  cashGames,
  handActions,
  handPlayers,
  handPots,
  handRaw,
  hands,
  importErrors,
  players,
  sessionHands,
  tournamentEvents,
  tournaments,
} from './schema';

export type InsertResult = 'inserted' | 'duplicate' | 'conflict';

function playerIds(db: Db, names: string[]): Map<string, number> {
  const unique = [...new Set(names)];
  db.insert(players).values(unique.map((name) => ({ name }))).onConflictDoNothing().run();
  return new Map(db.select().from(players).where(inArray(players.name, unique)).all().map((p) => [p.name, p.id]));
}

function cashGameId(db: Db, hand: ParsedHand): number {
  const { currency, bettingType, smallBlind, bigBlind } = hand;
  const key = [currency ?? 'play', bettingType, smallBlind, bigBlind].join(':');
  db.insert(cashGames).values({ key, currency, bettingType, smallBlind, bigBlind }).onConflictDoNothing().run();
  return db.select({ id: cashGames.id }).from(cashGames).where(eq(cashGames.key, key)).get()!.id;
}

function tournamentId(db: Db, { id: psTournamentId, name, buyIn, bounty, fee, currency, isFreeroll }: NonNullable<ParsedHand['tournament']>): number {
  db.insert(tournaments)
    .values({ psTournamentId, name, buyIn, bounty, fee, currency, isFreeroll })
    // Fill gaps left by an earlier file, but never overwrite known values.
    .onConflictDoUpdate({
      target: tournaments.psTournamentId,
      set: {
        buyIn: sql`coalesce(buy_in, excluded.buy_in)`,
        bounty: sql`coalesce(bounty, excluded.bounty)`,
        fee: sql`coalesce(fee, excluded.fee)`,
        currency: sql`coalesce(currency, excluded.currency)`,
        isFreeroll: sql`max(is_freeroll, excluded.is_freeroll)`,
      },
    })
    .run();
  return db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.psTournamentId, psTournamentId)).get()!.id;
}

/** Stores one hand. The PokerStars hand number is the identity, so a second import changes nothing. */
export function insertHand(db: Db, hand: ParsedHand, importFileId: number | null): InsertResult {
  const existing = db
    .select({ raw: handRaw.raw })
    .from(hands)
    .innerJoin(handRaw, eq(handRaw.handId, hands.id))
    .where(eq(hands.psHandId, hand.handId))
    .get();
  if (existing) return existing.raw === hand.raw ? 'duplicate' : 'conflict';

  const ids = playerIds(db, hand.players.map((p) => p.name));
  const hero = hand.players.find((p) => p.isHero)!;
  const tournament = hand.tournament ? tournamentId(db, hand.tournament) : null;
  const handId = db
    .insert(hands)
    .values({
      psHandId: hand.handId,
      importFileId,
      format: hand.format,
      cashGameId: tournament === null ? cashGameId(db, hand) : null,
      tournamentId: tournament,
      playedAt: hand.playedAt,
      timestampRaw: hand.timestampRaw,
      tableName: hand.tableName,
      maxSeats: hand.maxSeats,
      buttonSeat: hand.buttonSeat,
      isZoom: hand.isZoom,
      level: hand.tournament?.level ?? null,
      smallBlind: hand.smallBlind,
      bigBlind: hand.bigBlind,
      ante: hand.ante,
      heroPlayerId: ids.get(hand.hero)!,
      heroCards: hand.heroCards.join(' '),
      heroPosition: hero.position,
      heroNet: hero.net,
      playerCount: hand.players.filter((p) => p.dealtIn).length,
      board: hand.board.join(' '),
      secondBoard: hand.secondBoard?.join(' ') ?? null,
      totalPot: hand.totalPot,
      rake: hand.rake,
      hasShowdown: hand.hasShowdown,
      warnings: hand.warnings,
      ...heroFacts(hand),
    })
    .returning({ id: hands.id })
    .get().id;

  db.insert(handRaw).values({ handId, raw: hand.raw }).run();
  db.insert(handPlayers)
    .values(
      hand.players.map((p) => ({
        handId,
        seat: p.seat,
        playerId: ids.get(p.name)!,
        dealtIn: p.dealtIn,
        position: p.position,
        startingStack: p.startingStack,
        endingStack: p.endingStack,
        bounty: p.bounty,
        cards: p.cards?.join(' ') ?? null,
        cardSource: p.cardSource,
        invested: p.invested,
        collected: p.collected,
        net: p.net,
      })),
    )
    .run();
  if (hand.actions.length > 0) {
    db.insert(handActions)
      .values(
        hand.actions.map((a, sequence) => ({
          handId,
          sequence,
          street: a.street,
          playerId: ids.get(a.player)!,
          type: a.type,
          amount: a.amount,
          toAmount: a.toAmount,
          allIn: a.allIn,
        })),
      )
      .run();
  }
  db.insert(handPots).values(hand.pots.map((p) => ({ handId, ...p }))).run();

  for (const event of hand.tournamentEvents) {
    if (tournament === null || event.player !== hand.hero) continue;
    db.insert(tournamentEvents)
      .values({
        handId,
        tournamentId: tournament,
        kind: event.kind,
        place: event.kind === 'finish' ? event.place : null,
        amount: event.kind === 'finish' ? event.prize : event.amount,
        currency: event.currency,
      })
      .run();
  }
  // An earlier failure for this hand is settled now that it has been read.
  db.delete(importErrors).where(eq(importErrors.psHandId, hand.handId)).run();
  return 'inserted';
}

export function handConditions(filter: HandFilter): SQL | undefined {
  const { search } = filter;
  const text = search?.replace(/[\\%_]/g, '\\$&');
  return and(
    filter.format && eq(hands.format, filter.format),
    filter.tournamentId ? eq(hands.tournamentId, filter.tournamentId) : undefined,
    filter.cashGameId ? eq(hands.cashGameId, filter.cashGameId) : undefined,
    filter.position && eq(hands.heroPosition, filter.position),
    filter.result && (filter.result === 'won' ? gt(hands.heroNet, 0) : lt(hands.heroNet, 0)),
    filter.showdown === undefined ? undefined : eq(hands.wentToShowdown, filter.showdown),
    filter.from === undefined ? undefined : gte(hands.playedAt, filter.from),
    filter.to === undefined ? undefined : lt(hands.playedAt, filter.to),
    filter.sessionId
      ? sql`${hands.id} in (select ${sessionHands.handId} from ${sessionHands} where ${sessionHands.sessionId} = ${filter.sessionId})`
      : undefined,
    text ? or(like(hands.psHandId, `${text}%`), sql`${hands.tableName} like ${`%${text}%`} escape '\\'`) : undefined,
  );
}

const listColumns = {
  id: hands.id,
  psHandId: hands.psHandId,
  format: hands.format,
  playedAt: hands.playedAt,
  tableName: hands.tableName,
  currency: cashGames.currency,
  smallBlind: hands.smallBlind,
  bigBlind: hands.bigBlind,
  tournamentId: hands.tournamentId,
  psTournamentId: tournaments.psTournamentId,
  heroCards: hands.heroCards,
  heroPosition: hands.heroPosition,
  heroNet: hands.heroNet,
  board: hands.board,
  totalPot: hands.totalPot,
  playerCount: hands.playerCount,
  wentToShowdown: hands.wentToShowdown,
  hasWarnings: sql<boolean>`${hands.warnings} <> '[]'`.mapWith(Boolean),
};

const selectList = (db: Db) =>
  db
    .select(listColumns)
    .from(hands)
    .leftJoin(cashGames, eq(cashGames.id, hands.cashGameId))
    .leftJoin(tournaments, eq(tournaments.id, hands.tournamentId));

export type HandListItem = ReturnType<ReturnType<typeof selectList>['all']>[number];

/** Playing order: hands dealt in the same second are ordered by hand number. */
export const PLAY_ORDER = [asc(hands.playedAt), asc(sql`length(${hands.psHandId})`), asc(hands.psHandId)];

export function listHands(db: Db, input: HandQuery): Page<HandListItem> {
  const query = handQuerySchema.parse(input);
  const where = handConditions(query);
  const column = { playedAt: hands.playedAt, net: hands.heroNet, pot: hands.totalPot }[query.sort];
  const direction = query.direction === 'asc' ? asc : desc;
  return {
    rows: selectList(db)
      .where(where)
      .orderBy(direction(column), direction(sql`length(${hands.psHandId})`), direction(hands.psHandId))
      .limit(query.pageSize)
      .offset(query.page * query.pageSize)
      .all(),
    total: db.select({ n: sql<number>`count(*)` }).from(hands).where(where).get()!.n,
  };
}

export interface HandLocation {
  id: number;
  raw: string;
  sessionId: number | null;
  tournamentId: number | null;
  previousId: number | null;
  nextId: number | null;
}

/** The original text of a hand and its neighbours in playing order within the session. */
export function getHand(db: Db, id: number): HandLocation | null {
  const row = db
    .select({ raw: handRaw.raw, sessionId: sessionHands.sessionId, tournamentId: hands.tournamentId })
    .from(hands)
    .innerJoin(handRaw, eq(handRaw.handId, hands.id))
    .leftJoin(sessionHands, eq(sessionHands.handId, hands.id))
    .where(eq(hands.id, id))
    .get();
  if (!row) return null;
  const siblings =
    row.sessionId === null
      ? []
      : db
          .select({ id: hands.id })
          .from(sessionHands)
          .innerJoin(hands, eq(hands.id, sessionHands.handId))
          .where(eq(sessionHands.sessionId, row.sessionId))
          .orderBy(...PLAY_ORDER)
          .all()
          .map((h) => h.id);
  const at = siblings.indexOf(id);
  return { id, ...row, previousId: siblings[at - 1] ?? null, nextId: at === -1 ? null : (siblings[at + 1] ?? null) };
}
