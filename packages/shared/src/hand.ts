import type { Card } from './cards';

/**
 * All amounts are integers in the smallest unit of the hand:
 * cents for real money, whole chips for tournaments and play money.
 */
export type Amount = number;

export type GameFormat = 'cash' | 'tournament';
export type BettingType = 'no-limit' | 'pot-limit' | 'fixed-limit';
export type Street = 'preflop' | 'flop' | 'turn' | 'river';
export const STREETS: readonly Street[] = ['preflop', 'flop', 'turn', 'river'];

export const POSITIONS = ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN'] as const;
export type Position = (typeof POSITIONS)[number];

export type ActionType =
  | 'ante'
  | 'small-blind'
  | 'big-blind'
  | 'dead-blind' // "small & big blinds": the small blind part is dead money
  | 'straddle'
  | 'fold'
  | 'check'
  | 'call'
  | 'bet'
  | 'raise'
  | 'uncalled-return'
  | 'collect'
  | 'show'
  | 'muck'
  | 'cash-out';

export interface HandAction {
  street: Street | 'showdown';
  player: string;
  type: ActionType;
  /** Chips moved by this action (into the pot, or back to the player for returns/collects). */
  amount: Amount;
  /** For raises: the player's total bet on this street after the action. */
  toAmount: Amount | null;
  allIn: boolean;
  /** For collects: which pot, as named by PokerStars ("pot", "main pot", "side pot-1"). */
  pot?: string;
  cards?: Card[];
  description?: string;
}

/**
 * How cards became known. A player whose cards are null never revealed them:
 * that is "unknown", and it is never guessed.
 */
export type CardSource = 'dealt' | 'shown' | 'mucked';

export interface HandPlayer {
  seat: number;
  name: string;
  isHero: boolean;
  /** False for seated players who were not dealt into this hand. */
  dealtIn: boolean;
  /** Null when it cannot be determined from the hand history. */
  position: Position | null;
  startingStack: Amount;
  /** Null when the hand's chip accounting does not balance. */
  endingStack: Amount | null;
  bounty: Amount | null;
  cards: Card[] | null;
  cardSource: CardSource | null;
  /** Total put in the pot, uncalled bets already deducted. */
  invested: Amount;
  collected: Amount;
  /** Null when the hand's chip accounting does not balance. */
  net: Amount | null;
}

export interface Pot {
  kind: 'total' | 'main' | 'side';
  index: number;
  amount: Amount;
}

export interface HandTournament {
  id: string;
  /** PokerStars does not write tournament names to hand histories, so this is normally null. */
  name: string | null;
  buyIn: Amount | null;
  bounty: Amount | null;
  fee: Amount | null;
  currency: string | null;
  isFreeroll: boolean;
  level: string | null;
}

export type TournamentEvent =
  | { kind: 'finish'; player: string; place: number | null; prize: Amount | null; currency: string | null }
  | { kind: 'bounty'; player: string; amount: Amount; currency: string | null }
  | { kind: 'rebuy' | 'addon'; player: string; amount: Amount | null; currency: string | null };

export interface HandWarning {
  code: 'UNRECOGNIZED_LINE' | 'POT_MISMATCH' | 'AMBIGUOUS_TIMESTAMP' | 'CASH_OUT' | 'RUN_IT_TWICE';
  message: string;
}

export interface ParsedHand {
  /** PokerStars hand number. A string, because it is an identifier and not a quantity. */
  handId: string;
  format: GameFormat;
  isZoom: boolean;
  isPlayMoney: boolean;
  bettingType: BettingType;
  /** ISO currency code. Null for play money and for tournament chips. */
  currency: string | null;
  smallBlind: Amount;
  bigBlind: Amount;
  ante: Amount;
  tournament: HandTournament | null;
  /** UTC epoch milliseconds. */
  playedAt: number;
  /** Timestamp exactly as PokerStars wrote it. */
  timestampRaw: string;
  tableName: string;
  maxSeats: number;
  buttonSeat: number;
  hero: string;
  heroCards: Card[];
  /** 0, 3, 4 or 5 cards. */
  board: Card[];
  /** Only for hands that were run twice. */
  secondBoard: Card[] | null;
  players: HandPlayer[];
  actions: HandAction[];
  pots: Pot[];
  totalPot: Amount;
  rake: Amount;
  hasShowdown: boolean;
  tournamentEvents: TournamentEvent[];
  warnings: HandWarning[];
  raw: string;
}

export type HandErrorCode =
  | 'INVALID_HEADER'
  | 'INVALID_TIMESTAMP'
  | 'INVALID_TABLE'
  | 'NO_SEATS'
  | 'INVALID_CARD'
  | 'INCOMPLETE_HAND'
  | 'MISSING_TOTAL_POT'
  | 'UNRECOGNIZED_TEXT'
  | 'INTERNAL_ERROR';

export interface HandParseError {
  code: HandErrorCode;
  message: string;
  handId: string | null;
  /** 1-based line in the source file where the record starts. */
  line: number;
  raw: string;
}

/** A valid record that is deliberately not imported. Its text is not retained. */
export interface SkippedHand {
  /** Observed hands (the user was not dealt in) and games other than Texas Hold'em. */
  reason: 'HERO_NOT_DEALT' | 'UNSUPPORTED_VARIANT';
  handId: string;
  line: number;
}

export interface TournamentSummary {
  tournamentId: string;
  buyIn: Amount | null;
  bounty: Amount | null;
  fee: Amount | null;
  currency: string | null;
  entrants: number | null;
  prizePool: Amount | null;
  heroPlace: number | null;
  /** Null when the summary does not state a prize for the user. */
  heroPrize: Amount | null;
  raw: string;
}
