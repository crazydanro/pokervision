import { pageSchema, type HandParseError, type Page, type PageQuery } from '@pokervision/shared';
import { and, asc, desc, eq, isNotNull, ne, sql } from 'drizzle-orm';
import type { Db } from './client';
import { importErrors, importFiles, importJobs } from './schema';

export interface FileInfo {
  path: string;
  size: number;
  modifiedAt: number;
}

/**
 * Puts a file in the queue. Returns false when nothing changed since it was last
 * imported, or when it is already waiting.
 */
export function enqueueFile(db: Db, info: FileInfo, now = Date.now()): boolean {
  return db.transaction((tx) => {
    const known = tx.select().from(importFiles).where(eq(importFiles.path, info.path)).get();
    if (known?.importedAt && known.size === info.size && known.modifiedAt === info.modifiedAt) return false;
    const file = tx
      .insert(importFiles)
      .values(info)
      // importedAt is cleared so that the file is retried after a crash.
      .onConflictDoUpdate({ target: importFiles.path, set: { size: info.size, modifiedAt: info.modifiedAt, importedAt: null } })
      .returning({ id: importFiles.id })
      .get();
    return tx.insert(importJobs).values({ fileId: file.id, status: 'queued', enqueuedAt: now }).onConflictDoNothing().run().changes > 0;
  });
}

const jobSelect = (db: Db) =>
  db.select({ job: importJobs, path: importFiles.path }).from(importJobs).innerJoin(importFiles, eq(importFiles.id, importJobs.fileId));

export type ImportJobRow = typeof importJobs.$inferSelect & { path: string };
const flatten = (r: { job: typeof importJobs.$inferSelect; path: string }): ImportJobRow => ({ ...r.job, path: r.path });

/** Takes the oldest waiting job and marks it as being processed. */
export function claimJob(db: Db, now = Date.now()): ImportJobRow | null {
  const next = jobSelect(db).where(eq(importJobs.status, 'queued')).orderBy(asc(importJobs.enqueuedAt), asc(importJobs.id)).get();
  if (!next) return null;
  db.update(importJobs).set({ status: 'processing', startedAt: now, attempts: sql`${importJobs.attempts} + 1` }).where(eq(importJobs.id, next.job.id)).run();
  return { ...flatten(next), attempts: next.job.attempts + 1 };
}

/** Returns a job to the queue, unless a newer job for the same file is already waiting. */
export function requeueJob(db: Db, id: number): void {
  const job = db.select().from(importJobs).where(eq(importJobs.id, id)).get();
  if (!job) return;
  const waiting = db.select().from(importJobs).where(and(eq(importJobs.fileId, job.fileId), eq(importJobs.status, 'queued'))).get();
  if (waiting) db.delete(importJobs).where(eq(importJobs.id, id)).run();
  else db.update(importJobs).set({ status: 'queued', startedAt: null }).where(eq(importJobs.id, id)).run();
}

/** After a crash or forced exit, unfinished jobs run again. Hands already stored are recognised as duplicates. */
export function recoverJobs(db: Db): number {
  const stuck = db.select({ id: importJobs.id }).from(importJobs).where(eq(importJobs.status, 'processing')).all();
  for (const { id } of stuck) requeueJob(db, id);
  return stuck.length;
}

export interface JobResult {
  imported: number;
  duplicates: number;
  skipped: number;
  errors: number;
  message: string | null;
}

export function completeJob(db: Db, job: ImportJobRow, file: FileInfo & { sha256: string }, result: JobResult, now = Date.now()): void {
  db.transaction((tx) => {
    tx.update(importJobs).set({ ...result, status: 'done', finishedAt: now }).where(eq(importJobs.id, job.id)).run();
    tx.update(importFiles)
      .set({ size: file.size, modifiedAt: file.modifiedAt, sha256: file.sha256, importedAt: now })
      .where(eq(importFiles.id, job.fileId))
      .run();
  });
}

export function failJob(db: Db, id: number, message: string, now = Date.now()): void {
  db.update(importJobs).set({ status: 'failed', finishedAt: now, message }).where(eq(importJobs.id, id)).run();
}

/** Another file whose imported content was identical, if there is one. */
export const findIdenticalFile = (db: Db, sha256: string, exceptId: number) =>
  db
    .select({ path: importFiles.path })
    .from(importFiles)
    .where(and(eq(importFiles.sha256, sha256), ne(importFiles.id, exceptId), isNotNull(importFiles.importedAt)))
    .get()?.path ?? null;

export const isSameContent = (db: Db, fileId: number, sha256: string) =>
  db.select({ sha: importFiles.sha256 }).from(importFiles).where(eq(importFiles.id, fileId)).get()?.sha === sha256;

export function replaceErrors(db: Db, fileId: number, errors: HandParseError[], now = Date.now()): void {
  db.transaction((tx) => {
    tx.delete(importErrors).where(eq(importErrors.fileId, fileId)).run();
    for (const { handId, line, code, message, raw } of errors) {
      tx.insert(importErrors).values({ fileId, psHandId: handId, line, code, message, raw, createdAt: now }).run();
    }
  });
}

/** Forgets what was imported from files, so that the next scan reads them all again. */
export function forgetFiles(db: Db): void {
  db.update(importFiles).set({ importedAt: null, sha256: null }).run();
}

export const countQueued = (db: Db) =>
  db.select({ n: sql<number>`count(*)` }).from(importJobs).where(eq(importJobs.status, 'queued')).get()!.n;
export const countErrors = (db: Db) => db.select({ n: sql<number>`count(*)` }).from(importErrors).get()!.n;

export function listJobs(db: Db, input: PageQuery): Page<ImportJobRow> {
  const { page, pageSize } = pageSchema.parse(input);
  return {
    rows: jobSelect(db).orderBy(desc(importJobs.id)).limit(pageSize).offset(page * pageSize).all().map(flatten),
    total: db.select({ n: sql<number>`count(*)` }).from(importJobs).get()!.n,
  };
}

export type ImportErrorRow = typeof importErrors.$inferSelect & { path: string };

export function listErrors(db: Db, input: PageQuery): Page<ImportErrorRow> {
  const { page, pageSize } = pageSchema.parse(input);
  return {
    rows: db
      .select({ error: importErrors, path: importFiles.path })
      .from(importErrors)
      .innerJoin(importFiles, eq(importFiles.id, importErrors.fileId))
      .orderBy(desc(importErrors.id))
      .limit(pageSize)
      .offset(page * pageSize)
      .all()
      .map((r) => ({ ...r.error, path: r.path })),
    total: countErrors(db),
  };
}
