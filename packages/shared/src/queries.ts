import { z } from 'zod';
import { POSITIONS } from './hand';

const id = z.number().int().positive();

export const handFilterSchema = z.object({
  format: z.enum(['cash', 'tournament']).optional(),
  sessionId: id.optional(),
  tournamentId: id.optional(),
  cashGameId: id.optional(),
  position: z.enum(POSITIONS).optional(),
  result: z.enum(['won', 'lost']).optional(),
  showdown: z.boolean().optional(),
  /** UTC epoch milliseconds, inclusive. */
  from: z.number().int().optional(),
  /** UTC epoch milliseconds, exclusive. */
  to: z.number().int().optional(),
  /** Matches the start of a hand number, or any part of a table name. */
  search: z.string().trim().max(100).optional(),
});
export type HandFilter = z.infer<typeof handFilterSchema>;

export const handQuerySchema = handFilterSchema.extend({
  sort: z.enum(['playedAt', 'net', 'pot']).default('playedAt'),
  direction: z.enum(['asc', 'desc']).default('desc'),
  page: z.number().int().min(0).default(0),
  pageSize: z.number().int().min(1).max(200).default(50),
});
export type HandQuery = z.input<typeof handQuerySchema>;

export const pageSchema = z.object({
  page: z.number().int().min(0).default(0),
  pageSize: z.number().int().min(1).max(200).default(25),
});
export type PageQuery = z.input<typeof pageSchema>;

export interface Page<T> {
  rows: T[];
  total: number;
}
