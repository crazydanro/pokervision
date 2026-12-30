import { settingsSchema, type AppSettings } from '@pokervision/shared';
import { sql } from 'drizzle-orm';
import type { Db } from './client';
import { applicationSettings } from './schema';

export function loadSettings(db: Db): AppSettings {
  const stored = Object.fromEntries(db.select().from(applicationSettings).all().map((r) => [r.key, r.value]));
  const parsed = settingsSchema.safeParse(stored);
  if (parsed.success) return parsed.data;
  // Drop only the values that are no longer valid.
  const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])));
  return settingsSchema.parse(Object.fromEntries(Object.entries(stored).filter(([k]) => !bad.has(k))));
}

export function saveSettings(db: Db, changes: Partial<AppSettings>): AppSettings {
  const next = settingsSchema.parse({ ...loadSettings(db), ...changes });
  db.insert(applicationSettings)
    .values(Object.entries(next).map(([key, value]) => ({ key, value: sql`${JSON.stringify(value)}` })))
    .onConflictDoUpdate({ target: applicationSettings.key, set: { value: sql`excluded.value` } })
    .run();
  return next;
}
