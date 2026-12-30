import { join } from 'node:path';
import * as store from '@pokervision/database';
import { parseHand } from '@pokervision/hand-history-parser';
import { checkDirectory, detectHandHistoryDirs, type ImportService, type Logger, type ProcessMonitor } from '@pokervision/import-pipeline';
import { buildReplay } from '@pokervision/poker-engine';
import { handFilterSchema, handQuerySchema, pageSchema, type AppSettings } from '@pokervision/shared';
import { app, dialog, shell, type BrowserWindow } from 'electron';
import { z } from 'zod';
import { LOCKED_METHODS, type Api, type ApiMethod } from './contract';

export interface ApiDeps {
  db: store.Db;
  location: store.DatabaseLocation;
  monitor: ProcessMonitor;
  imports: ImportService;
  log: Logger & { dir: string };
  window: () => BrowserWindow | null;
  settings: () => AppSettings;
  setSettings: (settings: AppSettings) => void;
  /** Regroups sessions now, or as soon as PokerStars has closed. */
  regroup: () => void;
  notifyData: () => void;
  notifyStatus: () => void;
  shutdown: () => Promise<void>;
}

type Handlers = { [K in ApiMethod]: (...args: Parameters<Api[K]>) => ReturnType<Api[K]> | Promise<ReturnType<Api[K]>> };

const id = z.number().int().positive();
/** Input is validated here because the renderer is not trusted. */
const INPUT: Record<ApiMethod, z.ZodType<unknown[]>> = {
  status: z.tuple([]),
  listHands: z.tuple([handQuerySchema]),
  getHand: z.tuple([id]),
  listSessions: z.tuple([pageSchema]),
  getSession: z.tuple([id]),
  renameSession: z.tuple([id, z.string().max(100).nullable()]),
  splitSession: z.tuple([id]),
  mergeSessions: z.tuple([z.array(id).min(2).max(200)]),
  moveSessionBoundary: z.tuple([id, z.enum(['start', 'end'])]),
  countCorrections: z.tuple([]),
  resetCorrections: z.tuple([]),
  listTournaments: z.tuple([pageSchema]),
  getTournament: z.tuple([id]),
  listCashGames: z.tuple([]),
  analyze: z.tuple([handFilterSchema]),
  cashResults: z.tuple([handFilterSchema]),
  listJobs: z.tuple([pageSchema]),
  listErrors: z.tuple([pageSchema]),
  importNow: z.tuple([]),
  rescan: z.tuple([]),
  // Values are validated by saveSettings. Parsing here would fill in defaults and reset the other settings.
  updateSettings: z.tuple([z.looseObject({})]),
  chooseDirectory: z.tuple([]),
  detectDirectories: z.tuple([]),
  checkDirectory: z.tuple([z.string().max(1000)]),
  createBackup: z.tuple([]),
  restoreBackup: z.tuple([]),
  openLogs: z.tuple([]),
};

export function createApi(deps: ApiDeps): (method: string, args: unknown) => Promise<unknown> {
  const { db, location, monitor, imports, log } = deps;
  const gap = () => deps.settings().sessionGapMinutes;
  const edit = (change: () => void) => {
    change();
    deps.notifyData();
  };

  const handlers: Handlers = {
    status: () => ({
      version: app.getVersion(),
      pokerStars: monitor.state,
      imports: imports.status(),
      settings: deps.settings(),
      dataDir: app.getPath('userData'),
    }),
    listHands: (query) => store.listHands(db, query),
    getHand: (handId) => {
      const found = store.getHand(db, handId);
      if (!found) return null;
      // The stored original is the source of truth, so a replay always reflects the current parser.
      const outcome = parseHand(found.raw);
      if (outcome.status !== 'parsed') return null;
      const { raw: _, ...rest } = found;
      return { ...rest, hand: outcome.hand, replay: buildReplay(outcome.hand) };
    },
    listSessions: (query) => store.listSessions(db, query, gap()),
    getSession: (sessionId) => store.getSession(db, sessionId, gap()),
    renameSession: (sessionId, name) => edit(() => store.renameSession(db, sessionId, name)),
    splitSession: (handId) => edit(() => store.splitSession(db, handId, gap())),
    mergeSessions: (ids) => edit(() => store.mergeSessions(db, ids, gap())),
    moveSessionBoundary: (handId, edge) => edit(() => store.moveSessionBoundary(db, handId, edge, gap())),
    countCorrections: () => store.countCorrections(db),
    resetCorrections: () => edit(() => store.resetCorrections(db, gap())),
    listTournaments: (query) => store.listTournaments(db, query),
    getTournament: (tournamentId) => store.getTournament(db, tournamentId),
    listCashGames: () => store.listCashGames(db),
    analyze: (filter) => store.analyze(db, filter),
    cashResults: (filter) => store.cashResultSeries(db, filter),
    listJobs: (query) => store.listJobs(db, query),
    listErrors: (query) => store.listErrors(db, query),
    importNow: () => imports.process(true),
    rescan: async () => {
      store.forgetFiles(db);
      await imports.watch(deps.settings().handHistoryDir);
    },
    updateSettings: async (changes) => {
      const before = deps.settings();
      const next = store.saveSettings(db, changes);
      deps.setSettings(next);
      if (next.handHistoryDir !== before.handHistoryDir) await imports.watch(next.handHistoryDir);
      if (next.sessionGapMinutes !== before.sessionGapMinutes) deps.regroup();
      if (next.autoImport && !before.autoImport) imports.process();
      deps.notifyStatus();
      return next;
    },
    chooseDirectory: async () => {
      const result = await dialog.showOpenDialog(deps.window()!, {
        title: 'Choose the PokerStars hand history folder',
        properties: ['openDirectory'],
        defaultPath: deps.settings().handHistoryDir ?? app.getPath('home'),
      });
      return result.filePaths[0] ?? null;
    },
    detectDirectories: () => detectHandHistoryDirs(),
    checkDirectory: (path) => checkDirectory(path),
    createBackup: async () => {
      const day = new Date().toISOString().slice(0, 10);
      const { filePath } = await dialog.showSaveDialog(deps.window()!, {
        title: 'Save a backup',
        defaultPath: join(app.getPath('documents'), `PokerVision backup ${day}.sqlite`),
        filters: [{ name: 'PokerVision backup', extensions: ['sqlite'] }],
      });
      if (!filePath) return null;
      if (filePath === location.file) throw new Error('Choose a different file: this is the database in use');
      store.backupDatabase(db, filePath);
      log.info(`Backup written to ${filePath}`);
      return filePath;
    },
    restoreBackup: async () => {
      const { filePaths } = await dialog.showOpenDialog(deps.window()!, {
        title: 'Choose a backup to restore',
        defaultPath: location.backupsDir,
        properties: ['openFile'],
        filters: [{ name: 'PokerVision backup', extensions: ['sqlite'] }],
      });
      const backup = filePaths[0];
      if (!backup) return false;
      store.assertValidBackup(backup, location.migrationsDir);
      const { response } = await dialog.showMessageBox(deps.window()!, {
        type: 'warning',
        message: 'Replace all PokerVision data with this backup?',
        detail: `${backup}\n\nThe current database is kept in the backups folder. PokerVision restarts afterwards.`,
        buttons: ['Restore', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
      });
      if (response !== 0) return false;
      await deps.shutdown();
      try {
        store.restoreDatabase(backup, location);
        log.info(`Restored ${backup}`);
      } finally {
        app.relaunch();
        app.exit();
      }
      return true;
    },
    openLogs: async () => {
      await shell.openPath(log.dir);
    },
  };

  return async (method, args) => {
    if (!Object.hasOwn(handlers, method)) throw new Error('Unknown method');
    const name = method as ApiMethod;
    if (LOCKED_METHODS.has(name) && monitor.state !== 'stopped') throw new Error('Locked while PokerStars is running');
    const input = INPUT[name].parse(args);
    try {
      return await (handlers[name] as (...a: unknown[]) => unknown)(...input);
    } catch (error) {
      log.error(`${name}: ${error instanceof Error ? error.stack : String(error)}`);
      throw error;
    }
  };
}
