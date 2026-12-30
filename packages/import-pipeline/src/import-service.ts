import { createHash } from 'node:crypto';
import type { Stats } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { setImmediate as yieldToEventLoop } from 'node:timers/promises';
import { watch, type FSWatcher } from 'chokidar';
import {
  applyTournamentSummary,
  claimJob,
  completeJob,
  countErrors,
  countQueued,
  enqueueFile,
  failJob,
  findIdenticalFile,
  insertHand,
  isSameContent,
  rebuildParticipations,
  rebuildSessions,
  recoverJobs,
  replaceErrors,
  requeueJob,
  type Db,
  type ImportJobRow,
  type JobResult,
} from '@pokervision/database';
import { decodeFile, isTournamentSummary, parseRecord, parseTournamentSummary, splitHands } from '@pokervision/hand-history-parser';
import type { AppSettings, HandParseError } from '@pokervision/shared';
import type { PokerStarsState } from './process-monitor';

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface ImportStatus {
  watching: string | null;
  watchError: string | null;
  processing: string | null;
  queued: number;
  errors: number;
}

export interface ImportServiceDeps {
  db: Db;
  settings: () => AppSettings;
  /** Runs a fresh check. Nothing is read from a file unless this answers "stopped". */
  checkPokerStars: () => Promise<PokerStarsState>;
  log: Logger;
  onStatus: () => void;
  /** Called after imported hands have changed the data. */
  onData: () => void;
}

const HANDS_PER_BATCH = 100;
/** A file written this recently may still be growing. */
const SETTLE_MS = 2_000;

type Outcome = 'done' | 'deferred' | 'unsettled';

export class ImportService {
  private watcher: FSWatcher | undefined;
  private watching: string | null = null;
  private watchError: string | null = null;
  private processing: string | null = null;
  private running: Promise<void> | undefined;
  private rerun: boolean | null = null;
  private retry: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(private readonly deps: ImportServiceDeps) {}

  async start(): Promise<void> {
    const recovered = recoverJobs(this.deps.db);
    if (recovered > 0) this.deps.log.warn(`Resuming ${recovered} import(s) interrupted by the last exit`);
    await this.watch(this.deps.settings().handHistoryDir);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.retry);
    await this.watcher?.close();
    await this.running;
  }

  status(): ImportStatus {
    return {
      watching: this.watching,
      watchError: this.watchError,
      processing: this.processing,
      queued: countQueued(this.deps.db),
      errors: countErrors(this.deps.db),
    };
  }

  /**
   * Watches a directory. Only names, sizes and dates are read here, so this is
   * safe while PokerStars is running. Existing files are reported on start, which
   * catches everything written while PokerVision was closed.
   */
  async watch(dir: string | null): Promise<void> {
    await this.watcher?.close();
    this.watcher = undefined;
    this.watching = dir;
    this.watchError = null;
    this.deps.onStatus();
    if (!dir) return;

    const { log } = this.deps;
    const seen = (path: string, stats?: Stats) => {
      // On Windows chokidar passes BigInt stats, although its types say otherwise.
      if (!stats || !enqueueFile(this.deps.db, { path, size: Number(stats.size), modifiedAt: Math.trunc(Number(stats.mtimeMs)) })) return;
      log.info(`Queued ${path}`);
      this.deps.onStatus();
      this.process();
    };
    this.watcher = watch(dir, {
      alwaysStat: true,
      ignored: (path, stats) => stats?.isFile() === true && !/\.txt$/i.test(path),
    });
    this.watcher
      .on('add', seen)
      .on('change', seen)
      .on('error', (error) => {
        this.watchError = error instanceof Error ? error.message : String(error);
        log.error(`Monitoring problem: ${this.watchError}`);
        this.deps.onStatus();
      });
    log.info(`Monitoring ${dir}`);
  }

  /**
   * Works through the queue. Does nothing while PokerStars is running. With
   * automatic imports off, it only runs when the user asks (`manual`).
   */
  process(manual = false): void {
    if (this.stopped || (!manual && !this.deps.settings().autoImport)) return;
    if (this.running) {
      this.rerun = this.rerun || manual;
      return;
    }
    clearTimeout(this.retry);
    this.running = this.drain()
      .catch((error: unknown) => this.deps.log.error(`Import stopped: ${error instanceof Error ? error.stack : String(error)}`))
      .finally(() => {
        this.running = undefined;
        this.processing = null;
        const again = this.rerun;
        this.rerun = null;
        this.deps.onStatus();
        if (again !== null) this.process(again);
      });
  }

  /** Resolves when the queue is not being worked on. */
  async idle(): Promise<void> {
    while (this.running) await this.running;
  }

  private async drain(): Promise<void> {
    const { db, log } = this.deps;
    let changed = false;
    try {
      while (!this.stopped) {
        if (countQueued(db) === 0) break;
        if ((await this.deps.checkPokerStars()) !== 'stopped') break;
        const job = claimJob(db);
        if (!job) break;
        this.processing = job.path;
        this.deps.onStatus();
        let outcome: Outcome = 'done';
        try {
          const result = await this.importFile(job);
          outcome = result.outcome;
          changed ||= result.changed;
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          const message = code === 'ENOENT' ? 'The file no longer exists' : error instanceof Error ? error.message : String(error);
          failJob(db, job.id, message);
          log.error(`Could not import ${job.path}: ${message}`);
        }
        if (outcome === 'done') continue;
        requeueJob(db, job.id);
        if (outcome === 'deferred') {
          log.info(`PokerStars was opened; ${job.path} goes back to the queue`);
          break;
        }
        // Still being written. Look again shortly instead of spinning on it.
        this.retry = setTimeout(() => this.process(true), SETTLE_MS);
        break;
      }
    } finally {
      if (changed) {
        rebuildParticipations(db);
        rebuildSessions(db, this.deps.settings().sessionGapMinutes);
        this.deps.onData();
      }
    }
  }

  private async importFile(job: ImportJobRow): Promise<{ outcome: Outcome; changed: boolean }> {
    const { db, log } = this.deps;
    const before = await stat(job.path);
    if (Date.now() - before.mtimeMs < SETTLE_MS) return { outcome: 'unsettled', changed: false };
    const bytes = await readFile(job.path);
    const after = await stat(job.path);
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs || bytes.length !== after.size) {
      return { outcome: 'unsettled', changed: false };
    }

    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const file = { path: job.path, size: after.size, modifiedAt: Math.trunc(after.mtimeMs), sha256 };
    const result: JobResult = { imported: 0, duplicates: 0, skipped: 0, errors: 0, message: null };
    const finish = (message: string | null, changed: boolean) => {
      completeJob(db, job, file, { ...result, message });
      log.info(`Imported ${job.path}: ${result.imported} new, ${result.duplicates} duplicate, ${result.skipped} skipped, ${result.errors} failed${message ? ` (${message})` : ''}`);
      return { outcome: 'done' as const, changed };
    };

    if (isSameContent(db, job.fileId, sha256)) return finish('Content unchanged since the last import', false);
    const twin = findIdenticalFile(db, sha256, job.fileId);
    if (twin) return finish(`Identical to ${twin}`, false);

    const content = decodeFile(bytes);
    if (isTournamentSummary(content)) {
      const summary = parseTournamentSummary(content);
      if (!summary) {
        result.skipped = 1;
        return finish("Summary of a tournament that is not Texas Hold'em", false);
      }
      applyTournamentSummary(db, summary);
      return finish('Tournament summary', true);
    }

    const { screenNames } = this.deps.settings();
    const records = splitHands(content);
    const errors: HandParseError[] = [];
    let conflicts = 0;
    for (let i = 0; i < records.length; i += HANDS_PER_BATCH) {
      if (i > 0) {
        await yieldToEventLoop();
        if (this.stopped || (await this.deps.checkPokerStars()) !== 'stopped') {
          return { outcome: 'deferred', changed: result.imported > 0 };
        }
      }
      // One transaction per batch: after a crash the finished batches are simply recognised as duplicates.
      db.transaction((tx) => {
        for (const record of records.slice(i, i + HANDS_PER_BATCH)) {
          const parsed = parseRecord(record);
          if (parsed.status === 'failed') errors.push(parsed.error);
          else if (parsed.status === 'skipped') result.skipped++;
          else if (screenNames.length > 0 && !screenNames.includes(parsed.hand.hero)) result.skipped++;
          else {
            const inserted = insertHand(tx as unknown as Db, parsed.hand, job.fileId);
            if (inserted === 'inserted') result.imported++;
            else result.duplicates++;
            if (inserted === 'conflict') {
              conflicts++;
              log.warn(`Hand ${parsed.hand.handId} in ${job.path} differs from the stored copy; the stored copy is kept`);
            }
          }
        }
      });
    }

    for (const e of errors) log.warn(`${job.path}:${e.line} ${e.code} ${e.message}`);
    replaceErrors(db, job.fileId, errors);
    result.errors = errors.length;
    return finish(conflicts > 0 ? `${conflicts} hand(s) differ from the stored copy, which was kept` : null, result.imported > 0);
  }
}
