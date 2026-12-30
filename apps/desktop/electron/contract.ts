import type {
  Analysis,
  CashGameRow,
  HandListItem,
  ImportErrorRow,
  ImportJobRow,
  ResultSeries,
  SessionDetail,
  SessionSummary,
  TournamentRow,
} from '@pokervision/database';
import type { DirectoryCheck, ImportStatus, PokerStarsState } from '@pokervision/import-pipeline';
import type { ReplayStep } from '@pokervision/poker-engine';
import type { AppSettings, HandFilter, HandQuery, Page, PageQuery, ParsedHand } from '@pokervision/shared';

export interface AppStatus {
  version: string;
  pokerStars: PokerStarsState;
  imports: ImportStatus;
  settings: AppSettings;
  dataDir: string;
}

export interface HandDetail {
  id: number;
  hand: ParsedHand;
  replay: ReplayStep[];
  sessionId: number | null;
  tournamentId: number | null;
  previousId: number | null;
  nextId: number | null;
}

/** Everything the interface can ask of the main process. */
export interface Api {
  status(): AppStatus;
  listHands(query: HandQuery): Page<HandListItem>;
  getHand(id: number): HandDetail | null;
  listSessions(query: PageQuery): Page<SessionSummary>;
  getSession(id: number): SessionDetail | null;
  renameSession(id: number, name: string | null): void;
  splitSession(handId: number): void;
  mergeSessions(ids: number[]): void;
  moveSessionBoundary(handId: number, edge: 'start' | 'end'): void;
  countCorrections(): number;
  resetCorrections(): void;
  listTournaments(query: PageQuery): Page<TournamentRow>;
  getTournament(id: number): TournamentRow | null;
  listCashGames(): CashGameRow[];
  analyze(filter: HandFilter): Analysis;
  cashResults(filter: HandFilter): ResultSeries[];
  listJobs(query: PageQuery): Page<ImportJobRow>;
  listErrors(query: PageQuery): Page<ImportErrorRow>;
  importNow(): void;
  rescan(): void;
  updateSettings(changes: Partial<AppSettings>): AppSettings;
  chooseDirectory(): string | null;
  detectDirectories(): string[];
  checkDirectory(path: string): DirectoryCheck;
  /** Returns the path written, or null when cancelled. */
  createBackup(): string | null;
  /** Restarts the app on success. Returns false when cancelled. */
  restoreBackup(): boolean;
  openLogs(): void;
}

export type ApiMethod = keyof Api;

/** Methods that expose or change hand data. Refused by the main process while PokerStars is running. */
export const LOCKED_METHODS: ReadonlySet<ApiMethod> = new Set<ApiMethod>([
  'listHands',
  'getHand',
  'listSessions',
  'getSession',
  'renameSession',
  'splitSession',
  'mergeSessions',
  'moveSessionBoundary',
  'countCorrections',
  'resetCorrections',
  'listTournaments',
  'getTournament',
  'listCashGames',
  'analyze',
  'cashResults',
  'listErrors', // carries the original text of hands
]);

export type AppEvent = 'status' | 'data';

export type Bridge = {
  [K in ApiMethod]: (...args: Parameters<Api[K]>) => Promise<ReturnType<Api[K]>>;
} & { on(event: AppEvent, listener: () => void): () => void };
