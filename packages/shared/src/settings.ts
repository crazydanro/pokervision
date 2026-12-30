import { z } from 'zod';

export const settingsSchema = z.object({
  handHistoryDir: z.string().nullable().default(null),
  /** Queue and import new files automatically. When off, imports only start on request. */
  autoImport: z.boolean().default(true),
  /** Minutes without a hand after which a playing session ends. */
  sessionGapMinutes: z.number().int().min(5).max(720).default(30),
  /** When not empty, only hands dealt to one of these screen names are imported. */
  screenNames: z.array(z.string().trim().min(1)).default([]),
});

export type AppSettings = z.infer<typeof settingsSchema>;
export const DEFAULT_SETTINGS: AppSettings = settingsSchema.parse({});
