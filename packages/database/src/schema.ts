import type { ActionType, CardSource, HandErrorCode, HandWarning, Position, Street } from '@pokervision/shared';
import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/*
 * Conventions: timestamps are UTC epoch milliseconds. Amounts are integers in the
 * hand's smallest unit (cents, or whole chips when the currency is null).
 */
const pk = () => integer('id').primaryKey({ autoIncrement: true });
const flag = (name: string) => integer(name, { mode: 'boolean' }).notNull();

export const players = sqliteTable('players', {
  id: pk(),
  name: text('name').notNull().unique(),
});

/** One row per distinct cash game: currency, betting type and blinds. */
export const cashGames = sqliteTable('cash_games', {
  id: pk(),
  key: text('key').notNull().unique(),
  currency: text('currency'),
  bettingType: text('betting_type').notNull(),
  smallBlind: integer('small_blind').notNull(),
  bigBlind: integer('big_blind').notNull(),
});

/** The tournament itself, as identified by PokerStars. */
export const tournaments = sqliteTable('tournaments', {
  id: pk(),
  psTournamentId: text('ps_tournament_id').notNull().unique(),
  name: text('name'),
  buyIn: integer('buy_in'),
  bounty: integer('bounty'),
  fee: integer('fee'),
  currency: text('currency'),
  isFreeroll: flag('is_freeroll').default(false),
  entrants: integer('entrants'),
  prizePool: integer('prize_pool'),
  summaryPlace: integer('summary_place'),
  summaryPrize: integer('summary_prize'),
  summaryRaw: text('summary_raw'),
});

/** The user's participation in a tournament, independent of playing sessions. */
export const tournamentParticipations = sqliteTable('tournament_participations', {
  id: pk(),
  tournamentId: integer('tournament_id').notNull().unique().references(() => tournaments.id, { onDelete: 'cascade' }),
  firstHandAt: integer('first_hand_at'),
  lastHandAt: integer('last_hand_at'),
  handCount: integer('hand_count').notNull(),
  tableCount: integer('table_count').notNull(),
  /** Known entries: one, plus one for every elimination that was followed by more hands. */
  entries: integer('entries').notNull(),
  /** "finished" only when a hand history or summary says so. Inactivity never sets it. */
  status: text('status', { enum: ['unknown', 'finished'] }).notNull(),
  place: integer('place'),
  prize: integer('prize'),
  bounties: integer('bounties').notNull(),
  cost: integer('cost'),
  net: integer('net'),
});

export const importFiles = sqliteTable(
  'import_files',
  {
    id: pk(),
    path: text('path').notNull().unique(),
    size: integer('size').notNull(),
    modifiedAt: integer('modified_at').notNull(),
    /** SHA-256 of the content that was last imported. */
    sha256: text('sha256'),
    importedAt: integer('imported_at'),
  },
  (t) => [index('import_files_sha256_idx').on(t.sha256)],
);

/** The persistent processing queue, and its history. */
export const importJobs = sqliteTable(
  'import_jobs',
  {
    id: pk(),
    fileId: integer('file_id').notNull().references(() => importFiles.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['queued', 'processing', 'done', 'failed'] }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    enqueuedAt: integer('enqueued_at').notNull(),
    startedAt: integer('started_at'),
    finishedAt: integer('finished_at'),
    imported: integer('imported').notNull().default(0),
    duplicates: integer('duplicates').notNull().default(0),
    skipped: integer('skipped').notNull().default(0),
    errors: integer('errors').notNull().default(0),
    message: text('message'),
  },
  (t) => [
    index('import_jobs_status_idx').on(t.status, t.enqueuedAt),
    // At most one waiting job per file.
    uniqueIndex('import_jobs_queued_idx').on(t.fileId).where(sql`status = 'queued'`),
  ],
);

/** Records that could not be parsed. Kept with their text until a later import succeeds. */
export const importErrors = sqliteTable(
  'import_errors',
  {
    id: pk(),
    fileId: integer('file_id').notNull().references(() => importFiles.id, { onDelete: 'cascade' }),
    psHandId: text('ps_hand_id'),
    line: integer('line').notNull(),
    code: text('code').$type<HandErrorCode>().notNull(),
    message: text('message').notNull(),
    raw: text('raw').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('import_errors_file_idx').on(t.fileId), index('import_errors_hand_idx').on(t.psHandId)],
);

export const hands = sqliteTable(
  'hands',
  {
    id: pk(),
    psHandId: text('ps_hand_id').notNull().unique(),
    importFileId: integer('import_file_id').references(() => importFiles.id, { onDelete: 'set null' }),
    format: text('format', { enum: ['cash', 'tournament'] }).notNull(),
    cashGameId: integer('cash_game_id').references(() => cashGames.id),
    tournamentId: integer('tournament_id').references(() => tournaments.id),
    playedAt: integer('played_at').notNull(),
    timestampRaw: text('timestamp_raw').notNull(),
    tableName: text('table_name').notNull(),
    maxSeats: integer('max_seats').notNull(),
    buttonSeat: integer('button_seat').notNull(),
    isZoom: flag('is_zoom'),
    level: text('level'),
    smallBlind: integer('small_blind').notNull(),
    bigBlind: integer('big_blind').notNull(),
    ante: integer('ante').notNull(),
    heroPlayerId: integer('hero_player_id').notNull().references(() => players.id),
    heroCards: text('hero_cards').notNull(),
    heroPosition: text('hero_position').$type<Position>(),
    /** Null when the result could not be verified against the stated pot. */
    heroNet: integer('hero_net'),
    playerCount: integer('player_count').notNull(),
    board: text('board').notNull(),
    secondBoard: text('second_board'),
    totalPot: integer('total_pot').notNull(),
    rake: integer('rake').notNull(),
    hasShowdown: flag('has_showdown'),
    warnings: text('warnings', { mode: 'json' }).$type<HandWarning[]>().notNull(),
    // The user's decisions in this hand, stored so that statistics are plain sums.
    preflopDecision: flag('preflop_decision'),
    vpip: flag('vpip'),
    pfr: flag('pfr'),
    threeBetChance: flag('three_bet_chance'),
    threeBet: flag('three_bet'),
    sawFlop: flag('saw_flop'),
    cBetChance: flag('c_bet_chance'),
    cBet: flag('c_bet'),
    wentToShowdown: flag('went_to_showdown'),
    wonAtShowdown: flag('won_at_showdown'),
    postflopAggressive: integer('postflop_aggressive').notNull(),
    postflopCalls: integer('postflop_calls').notNull(),
  },
  (t) => [
    index('hands_played_at_idx').on(t.playedAt),
    index('hands_format_played_at_idx').on(t.format, t.playedAt),
    index('hands_cash_game_idx').on(t.cashGameId, t.playedAt),
    index('hands_tournament_idx').on(t.tournamentId, t.playedAt),
    index('hands_position_idx').on(t.heroPosition),
  ],
);

/** Original text, byte for byte apart from line endings. Separate so that listing hands stays fast. */
export const handRaw = sqliteTable('hand_raw', {
  handId: integer('hand_id').primaryKey().references(() => hands.id, { onDelete: 'cascade' }),
  raw: text('raw').notNull(),
});

export const handPlayers = sqliteTable(
  'hand_players',
  {
    handId: integer('hand_id').notNull().references(() => hands.id, { onDelete: 'cascade' }),
    seat: integer('seat').notNull(),
    playerId: integer('player_id').notNull().references(() => players.id),
    dealtIn: flag('dealt_in'),
    position: text('position').$type<Position>(),
    startingStack: integer('starting_stack').notNull(),
    endingStack: integer('ending_stack'),
    bounty: integer('bounty'),
    /** Null means never revealed. */
    cards: text('cards'),
    cardSource: text('card_source').$type<CardSource>(),
    invested: integer('invested').notNull(),
    collected: integer('collected').notNull(),
    net: integer('net'),
  },
  (t) => [primaryKey({ columns: [t.handId, t.seat] }), index('hand_players_player_idx').on(t.playerId)],
);

export const handActions = sqliteTable(
  'hand_actions',
  {
    handId: integer('hand_id').notNull().references(() => hands.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    street: text('street').$type<Street | 'showdown'>().notNull(),
    playerId: integer('player_id').notNull().references(() => players.id),
    type: text('type').$type<ActionType>().notNull(),
    amount: integer('amount').notNull(),
    toAmount: integer('to_amount'),
    allIn: flag('all_in'),
  },
  (t) => [primaryKey({ columns: [t.handId, t.sequence] })],
);

export const handPots = sqliteTable(
  'hand_pots',
  {
    handId: integer('hand_id').notNull().references(() => hands.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['total', 'main', 'side'] }).notNull(),
    index: integer('pot_index').notNull(),
    amount: integer('amount').notNull(),
  },
  (t) => [primaryKey({ columns: [t.handId, t.kind, t.index] })],
);

/** The user's own finishes, bounties, rebuys and add-ons, as stated in hand histories. */
export const tournamentEvents = sqliteTable(
  'tournament_events',
  {
    id: pk(),
    handId: integer('hand_id').notNull().references(() => hands.id, { onDelete: 'cascade' }),
    tournamentId: integer('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['finish', 'bounty', 'rebuy', 'addon'] }).notNull(),
    place: integer('place'),
    amount: integer('amount'),
    currency: text('currency'),
  },
  (t) => [index('tournament_events_tournament_idx').on(t.tournamentId)],
);

/** A continuous period of play. May span any mix of tables, stakes and tournaments. */
export const playingSessions = sqliteTable(
  'playing_sessions',
  {
    id: pk(),
    /** Set only when the user renames the session. */
    name: text('name'),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at').notNull(),
    handCount: integer('hand_count').notNull(),
  },
  (t) => [index('playing_sessions_started_idx').on(t.startedAt)],
);

/** Time spent at one cash table within a playing session. */
export const cashTableSessions = sqliteTable(
  'cash_table_sessions',
  {
    id: pk(),
    sessionId: integer('session_id').notNull().references(() => playingSessions.id, { onDelete: 'cascade' }),
    cashGameId: integer('cash_game_id').notNull().references(() => cashGames.id),
    tableName: text('table_name').notNull(),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at').notNull(),
    handCount: integer('hand_count').notNull(),
    net: integer('net').notNull(),
    unknownResults: integer('unknown_results').notNull(),
  },
  (t) => [uniqueIndex('cash_table_sessions_unique_idx').on(t.sessionId, t.cashGameId, t.tableName)],
);

export const sessionHands = sqliteTable(
  'session_hands',
  {
    handId: integer('hand_id').primaryKey().references(() => hands.id, { onDelete: 'cascade' }),
    sessionId: integer('session_id').notNull().references(() => playingSessions.id, { onDelete: 'cascade' }),
  },
  (t) => [index('session_hands_session_idx').on(t.sessionId)],
);

/** Manual session edits, replayed on every rebuild. See the session-manager package. */
export const sessionCorrections = sqliteTable('session_corrections', {
  id: pk(),
  kind: text('kind', { enum: ['break', 'join'] }).notNull(),
  handId: integer('hand_id').notNull().references(() => hands.id, { onDelete: 'cascade' }),
  fromHandId: integer('from_hand_id').references(() => hands.id, { onDelete: 'cascade' }),
  createdAt: integer('created_at').notNull(),
});

export const applicationSettings = sqliteTable('application_settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
});
