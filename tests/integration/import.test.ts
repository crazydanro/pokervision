import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as store from '../../packages/database/src/index';
import { checkDirectory, detectHandHistoryDirs, ImportService, ProcessMonitor, type PokerStarsState } from '../../packages/import-pipeline/src/index';
import { DEFAULT_SETTINGS, type AppSettings } from '../../packages/shared/src/index';

const root = fileURLToPath(new URL('../..', import.meta.url));
const fixture = (name: string) => join(root, 'tests/fixtures', name);
const migrationsDir = join(root, 'packages/database/migrations');

let dir: string;
let history: string;
let db: store.Db;
let state: PokerStarsState;
let settings: AppSettings;
let service: ImportService;
const log = { info: () => {}, warn: () => {}, error: vi.fn() };

const location = () => ({ file: join(dir, 'data', 'pv.sqlite'), migrationsDir, backupsDir: join(dir, 'backups') });
const makeService = () =>
  new ImportService({ db, settings: () => settings, checkPokerStars: async () => state, log, onStatus: () => {}, onData: () => {} });

/** Writes into the watched folder with an old date, as a file that is no longer changing. */
function place(name: string, content: string): string {
  const path = join(history, name);
  writeFileSync(path, content);
  settle(path);
  return path;
}
let age = 100;
function settle(path: string) {
  const t = Date.now() / 1000 - 100 + age++ / 100;
  utimesSync(path, t, t);
}
const text = (name: string) => readFileSync(fixture(name), 'utf8');
const handCount = () => store.listHands(db, {}).total;
const until = (check: () => void) => vi.waitFor(check, { timeout: 5_000, interval: 25 });
const jobs = () => store.listJobs(db, {}).rows;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pokervision-'));
  history = join(dir, 'HandHistory', 'HeroRO');
  mkdirSync(history, { recursive: true });
  db = store.openDatabase(location());
  state = 'stopped';
  settings = { ...DEFAULT_SETTINGS, handHistoryDir: join(dir, 'HandHistory') };
  service = makeService();
  log.error.mockClear();
});
afterEach(async () => {
  await service.stop();
  db.$client.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe('importing', () => {
  it('imports existing and new files into one session, across tables and formats', async () => {
    place('cash.txt', text('cash.txt'));
    await service.start();
    await until(() => expect(handCount()).toBe(3));
    place('tournament.txt', text('tournament.txt'));
    await until(() => expect(handCount()).toBe(5));
    await service.idle();

    const sessions = store.listSessions(db, {}, 30);
    // 20:00-20:03 together, then the final table more than two hours later.
    expect(sessions.rows.map((s) => [s.handCount, s.cashHands, s.tournamentHands])).toEqual([[1, 0, 1], [4, 3, 1]]);
    const [late, first] = sessions.rows as [store.SessionSummary, store.SessionSummary];
    expect(first.cashResults).toEqual([{ currency: 'USD', net: 545 + 5 - 250, hands: 3, unknown: 0 }]);
    expect(first.stakes.map((s) => s.bigBlind)).toEqual([10, 25]);
    // The tournament result belongs to the session it ended in, once.
    expect(first.tournamentResults).toEqual([]);
    expect(late.tournamentResults).toEqual([{ currency: 'USD', net: 3140 + 187 - 550, hands: 1, unknown: 0 }]);
    expect(store.listTournaments(db, {}).rows).toMatchObject([
      { psTournamentId: '3700000001', status: 'finished', place: 2, prize: 3140, bounties: 187, handCount: 2, tableCount: 2, entries: 1 },
    ]);
    expect(jobs().find((j) => j.path.endsWith('cash.txt'))).toMatchObject({ status: 'done', imported: 3, skipped: 1 });
    expect(log.error).not.toHaveBeenCalled();
  });

  it('never reads files while PokerStars runs, and catches up once it closes', async () => {
    state = 'running';
    place('cash.txt', text('cash.txt'));
    await service.start();
    await until(() => expect(service.status().queued).toBe(1));
    service.process(true);
    await service.idle();
    expect(handCount()).toBe(0);
    state = 'unknown';
    service.process(true);
    await service.idle();
    expect(handCount()).toBe(0);
    state = 'stopped';
    service.process();
    await service.idle();
    expect(handCount()).toBe(3);
  });

  it('puts a file back when PokerStars opens in the middle of it, then finishes without duplicates', async () => {
    const one = text('cash.txt').split(/\n\n\n\n/)[1]!;
    const many = Array.from({ length: 250 }, (_, i) => one.replace('#240000000002', `#25${String(i).padStart(10, '0')}`)).join('\n\n\n\n');
    place('big.txt', many);
    let checks = 0;
    service = new ImportService({
      db, settings: () => settings, log, onStatus: () => {}, onData: () => {},
      checkPokerStars: async () => (++checks === 2 ? 'running' : 'stopped'),
    });
    await service.start();
    await until(() => expect(handCount()).toBe(100));
    await service.idle();
    expect(service.status().queued).toBe(1);
    expect(store.listSessions(db, {}, 30).rows[0]!.handCount).toBe(100);
    service.process();
    await service.idle();
    expect(handCount()).toBe(250);
    expect(jobs()).toMatchObject([{ status: 'done', imported: 150, duplicates: 100 }]);
  });

  it('avoids duplicates when files are copied, renamed or extended', async () => {
    const path = place('a.txt', text('cash.txt'));
    await service.start();
    await until(() => expect(handCount()).toBe(3));
    copyFileSync(path, join(history, 'copy.txt'));
    settle(join(history, 'copy.txt'));
    await until(() => expect(jobs()[0]).toMatchObject({ status: 'done', message: expect.stringContaining('Identical') }));
    renameSync(path, join(history, 'renamed.txt'));
    await until(() => expect(jobs()).toHaveLength(3));
    await service.idle();
    appendFileSync(join(history, 'renamed.txt'), '\n\n\n' + text('zoom-run-twice.txt'));
    settle(join(history, 'renamed.txt'));
    await until(() => expect(handCount()).toBe(4));
    expect(jobs()[0]).toMatchObject({ imported: 1, duplicates: 3 });
  });

  it('waits for a file that is still being written', async () => {
    writeFileSync(join(history, 'fresh.txt'), text('cash.txt'));
    await service.start();
    await until(() => expect(service.status().queued).toBe(1));
    await service.idle();
    expect(handCount()).toBe(0);
    await until(() => expect(handCount()).toBe(3));
  });

  it('records failures with their text, and clears them once the hand is complete', async () => {
    const whole = text('cash.txt').split(/\n\n\n\n/)[0]!;
    const path = place('partial.txt', whole.slice(0, 900));
    await service.start();
    await until(() => expect(store.countErrors(db)).toBe(1));
    expect(store.listErrors(db, {}).rows[0]).toMatchObject({ code: 'INCOMPLETE_HAND', psHandId: '240000000001', line: 1 });
    await service.idle();
    writeFileSync(path, whole);
    settle(path);
    await until(() => expect(handCount()).toBe(1));
    await service.idle();
    expect(store.countErrors(db)).toBe(0);
  });

  it('resumes interrupted work after a restart', async () => {
    place('cash.txt', text('cash.txt'));
    state = 'running';
    await service.start();
    await until(() => expect(service.status().queued).toBe(1));
    store.claimJob(db); // the app dies here
    await service.stop();
    db.$client.close();
    db = store.openDatabase(location());
    state = 'stopped';
    service = makeService();
    await service.start();
    service.process();
    await service.idle();
    await until(() => expect(handCount()).toBe(3));
  });

  it('only runs on request when automatic imports are off, and respects screen names', async () => {
    settings = { ...settings, autoImport: false, screenNames: ['SomebodyElse'] };
    place('cash.txt', text('cash.txt'));
    await service.start();
    await until(() => expect(service.status().queued).toBe(1));
    await service.idle();
    expect(jobs()[0]!.status).toBe('queued');
    service.process(true);
    await service.idle();
    expect(jobs()[0]).toMatchObject({ status: 'done', imported: 0, skipped: 4 });
    expect(readdirSync(history)).toEqual(['cash.txt']);
  });

  it('uses tournament summaries for the final result', async () => {
    const late = text('tournament.txt').split(/\n\n\n\n/)[0]!.replaceAll('3700000001', '3700000002');
    place('t.txt', late);
    await service.start();
    await until(() => expect(store.listTournaments(db, {}).rows).toMatchObject([{ status: 'unknown', place: null, net: null }]));
    place('TS.txt', text('tournament-summary.txt'));
    await until(() => expect(store.listTournaments(db, {}).rows).toMatchObject([{ status: 'finished', place: 3, prize: 670 }]));
  });
});

describe('manual session edits', () => {
  const layout = () => store.listSessions(db, {}, settings.sessionGapMinutes).rows.reverse().map((s) => s.handCount);
  const ids = () => store.listHands(db, { direction: 'asc' }).rows.map((h) => h.id);
  const sessionIds = () => store.listSessions(db, {}, 30).rows.reverse().map((s) => s.id);

  beforeEach(async () => {
    place('cash.txt', text('cash.txt'));
    place('tournament.txt', text('tournament.txt'));
    await service.start();
    await until(() => expect(handCount()).toBe(5));
    await service.idle();
  });

  it('splits at a hand, and the larger part keeps the name', () => {
    expect(layout()).toEqual([4, 1]);
    const original = sessionIds()[0]!;
    store.renameSession(db, original, 'Evening grind');
    store.splitSession(db, ids()[3]!, 30);
    expect(layout()).toEqual([3, 1, 1]);
    expect(sessionIds()[0]).toBe(original);
    expect(store.getSession(db, original, 30)!.name).toBe('Evening grind');
  });

  it('moves a boundary in both directions', () => {
    store.splitSession(db, ids()[2]!, 30);
    expect(layout()).toEqual([2, 2, 1]);
    store.moveSessionBoundary(db, ids()[3]!, 'start', 30);
    expect(layout()).toEqual([3, 1, 1]);
    store.moveSessionBoundary(db, ids()[0]!, 'end', 30);
    expect(layout()).toEqual([1, 3, 1]);
    store.rebuildSessions(db, 30);
    expect(layout()).toEqual([1, 3, 1]);
  });

  it('merges across a gap, keeps the name, and can be reset', () => {
    const [first, second] = sessionIds() as [number, number];
    store.renameSession(db, first, 'Evening grind');
    store.mergeSessions(db, [first, second], 30);
    expect(layout()).toEqual([5]);
    expect(store.getSession(db, first, 30)).toMatchObject({ name: 'Evening grind', handCount: 5, tables: [{ handCount: 2 }, { handCount: 1 }] });
    store.resetCorrections(db, 30);
    expect(layout()).toEqual([4, 1]);
    expect(() => store.splitSession(db, ids()[0]!, 30)).toThrow('already starts');
  });

  it('analyses only the user', () => {
    const { overall, byPosition } = store.analyze(db, { format: 'cash' });
    expect(overall).toMatchObject({ hands: 3, net: 300, unknownResults: 0, rates: { vpip: 1, pfr: 1, threeBet: 1 } });
    expect(byPosition.map((p) => p.position).sort()).toEqual(['BB', 'BTN']);
    expect(store.cashResultSeries(db, {})).toMatchObject([{ currency: 'USD', net: 300, points: [{ net: 0 }, { net: 545 }, { net: 550 }, { net: 300 }] }]);
  });

  it('filters and pages hands', () => {
    expect(store.listHands(db, { result: 'lost', format: 'cash' }).rows.map((h) => h.psHandId)).toEqual(['240000000003']);
    expect(store.listHands(db, { search: 'halley' }).total).toBe(2);
    expect(store.listHands(db, { search: '%' }).total).toBe(0);
    expect(store.listHands(db, { pageSize: 2, page: 2 })).toMatchObject({ total: 5, rows: [{ psHandId: '240000000001' }] });
    expect(store.getHand(db, ids()[1]!)).toMatchObject({ previousId: ids()[0], nextId: ids()[2] });
  });

  it('backs up, validates and restores', () => {
    const backup = join(dir, 'backup.sqlite');
    store.backupDatabase(db, backup);
    db.run('delete from hands');
    expect(handCount()).toBe(0);
    db.$client.close();
    store.restoreDatabase(backup, location());
    db = store.openDatabase(location());
    expect(handCount()).toBe(5);
    expect(() => store.assertValidBackup(fixture('cash.txt'), migrationsDir)).toThrow(store.InvalidBackupError);
  });
});

it('detects damage instead of using a corrupt database', () => {
  const file = join(dir, 'bad.sqlite');
  writeFileSync(file, 'x'.repeat(5000));
  expect(() => store.openDatabase({ ...location(), file })).toThrow(store.DatabaseCorruptError);
});

it('keeps settings, and falls back when a stored value is invalid', () => {
  store.saveSettings(db, { sessionGapMinutes: 45, handHistoryDir: 'C:\\x' });
  expect(store.loadSettings(db)).toMatchObject({ sessionGapMinutes: 45, handHistoryDir: 'C:\\x' });
  db.run(`update application_settings set value = '"soon"' where key = 'sessionGapMinutes'`);
  expect(store.loadSettings(db)).toMatchObject({ sessionGapMinutes: 30, handHistoryDir: 'C:\\x' });
});

it('needs two clear checks after PokerStars was running, and fails closed', async () => {
  let names: string[] | Error = ['explorer.exe', 'PokerStars.exe'];
  const seen: PokerStarsState[] = [];
  const monitor = new ProcessMonitor(async () => { if (names instanceof Error) throw names; return names; }, (s) => seen.push(s));
  await monitor.check();
  names = ['explorer.exe', 'PokerVision.exe'];
  expect(await monitor.check()).toBe('running');
  expect(await monitor.check()).toBe('stopped');
  names = new Error('denied');
  await monitor.check();
  expect(seen).toEqual(['running', 'stopped', 'unknown']);
});

it('finds hand history folders of any regional client', async () => {
  mkdirSync(join(dir, 'PokerStars.RO', 'HandHistory'), { recursive: true });
  expect(await detectHandHistoryDirs({ LOCALAPPDATA: dir })).toEqual([join(dir, 'PokerStars.RO', 'HandHistory')]);
  expect(await checkDirectory(join(dir, 'nope'))).toEqual({ ok: false, reason: 'This folder does not exist' });
});
