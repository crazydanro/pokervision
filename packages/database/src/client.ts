import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import Sqlite from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema';

export type Db = BetterSQLite3Database<typeof schema> & { $client: Sqlite.Database };

export class DatabaseCorruptError extends Error {}
export class InvalidBackupError extends Error {}

/** Marks files as PokerVision databases ("PKVN"). */
const APPLICATION_ID = 0x504b564e;
const AUTO_BACKUPS_KEPT = 5;

export interface DatabaseLocation {
  file: string;
  migrationsDir: string;
  backupsDir: string;
}

const migrationTags = (dir: string): number[] =>
  (JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as { entries: { when: number }[] }).entries.map((e) => e.when);

function lastMigration(sqlite: Sqlite.Database): number {
  const exists = sqlite.prepare("select 1 from sqlite_master where name = '__drizzle_migrations'").get();
  if (!exists) return 0;
  return (sqlite.prepare('select max(created_at) as at from __drizzle_migrations').get() as { at: number | null }).at ?? 0;
}

const isHealthy = (sqlite: Sqlite.Database) => sqlite.pragma('quick_check', { simple: true }) === 'ok';

/** Opens the database, checks it, and applies pending migrations after taking a backup. */
export function openDatabase({ file, migrationsDir, backupsDir }: DatabaseLocation): Db {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const isNew = file === ':memory:' || !existsSync(file);
  const sqlite = new Sqlite(file);
  try {
    // WAL with a committed transaction per batch: an interrupted import rolls back on the next open.
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('synchronous = NORMAL');
    sqlite.pragma('foreign_keys = ON');
    if (!isNew && !isHealthy(sqlite)) throw new DatabaseCorruptError('The database file is damaged');
    const latest = Math.max(...migrationTags(migrationsDir));
    const current = lastMigration(sqlite);
    if (current > latest) throw new Error('This database was created by a newer version of PokerVision');
    if (!isNew && current < latest) writeBackup(sqlite, join(backupsDir, autoName('before-update')));
    const db = drizzle(sqlite, { schema }) as Db;
    migrate(db, { migrationsFolder: migrationsDir });
    sqlite.pragma(`application_id = ${APPLICATION_ID}`);
    return db;
  } catch (error) {
    sqlite.close();
    if ((error as { code?: string }).code?.match(/^SQLITE_(CORRUPT|NOTADB)/)) {
      throw new DatabaseCorruptError('The database file is damaged');
    }
    throw error;
  }
}

const autoName = (label: string, now = new Date()) =>
  `pokervision-${now.toISOString().replace(/[:.]/g, '-')}-${label}.sqlite`;

/** Writes a complete, consistent copy, even while the database is in use. */
function writeBackup(sqlite: Sqlite.Database, target: string): void {
  mkdirSync(dirname(target), { recursive: true });
  const partial = `${target}.partial`;
  rmSync(partial, { force: true });
  sqlite.prepare('vacuum into ?').run(partial);
  renameSync(partial, target);
}

export const backupDatabase = (db: Db, target: string) => writeBackup(db.$client, target);

const listAuto = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((f) => /^pokervision-.*-auto\.sqlite$/.test(f)).sort() : [];

/** Takes a backup when the newest automatic one is over a day old, and prunes old ones. */
export function autoBackup(db: Db, dir: string, now = new Date()): string | null {
  const newest = listAuto(dir).at(-1);
  const cutoff = autoName('auto', new Date(now.getTime() - 86_400_000));
  if (newest && newest > cutoff) return null;
  const file = join(dir, autoName('auto', now));
  backupDatabase(db, file);
  for (const old of listAuto(dir).slice(0, -AUTO_BACKUPS_KEPT)) rmSync(join(dir, old));
  return file;
}

export function latestBackup(dir: string): string | null {
  const all = existsSync(dir) ? readdirSync(dir).filter((f) => /^pokervision-.*\.sqlite$/.test(f)).sort() : [];
  return all.length > 0 ? join(dir, all.at(-1)!) : null;
}

/** Throws InvalidBackupError unless the file is a healthy PokerVision database. */
export function assertValidBackup(file: string, migrationsDir: string): void {
  let sqlite: Sqlite.Database | undefined;
  try {
    sqlite = new Sqlite(file, { readonly: true, fileMustExist: true });
    if (sqlite.pragma('application_id', { simple: true }) !== APPLICATION_ID) {
      throw new InvalidBackupError('This file is not a PokerVision backup');
    }
    if (!isHealthy(sqlite)) throw new InvalidBackupError('This backup is damaged');
    if (lastMigration(sqlite) > Math.max(...migrationTags(migrationsDir))) {
      throw new InvalidBackupError('This backup was created by a newer version of PokerVision');
    }
  } catch (error) {
    if (error instanceof InvalidBackupError) throw error;
    throw new InvalidBackupError('This file is not a PokerVision backup');
  } finally {
    sqlite?.close();
  }
}

/**
 * Replaces the closed database with a backup. The replaced files are kept next to
 * the backups, so a restore can itself be undone.
 */
export function restoreDatabase(backup: string, { file, migrationsDir, backupsDir }: DatabaseLocation): void {
  assertValidBackup(backup, migrationsDir);
  const incoming = `${file}.restoring`;
  rmSync(incoming, { force: true });
  const source = new Sqlite(backup, { readonly: true });
  try {
    source.prepare('vacuum into ?').run(incoming);
  } finally {
    source.close();
  }
  mkdirSync(backupsDir, { recursive: true });
  const replaced = join(backupsDir, `replaced-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(file + suffix)) renameSync(file + suffix, replaced + suffix);
  }
  renameSync(incoming, file);
}
