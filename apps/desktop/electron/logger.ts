import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Logger } from '@pokervision/import-pipeline';

const MAX_BYTES = 2 * 1024 * 1024;

/** Plain text log with one older generation. It stays on this computer. */
export function createLogger(dir: string): Logger & { dir: string } {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'pokervision.log');
  const write = (level: string, message: string) => {
    try {
      if (existsSync(file) && statSync(file).size > MAX_BYTES) renameSync(file, join(dir, 'pokervision.old.log'));
      appendFileSync(file, `${new Date().toISOString()} ${level} ${message}\n`);
    } catch (error) {
      console.error('Could not write the log', error);
    }
  };
  return {
    dir,
    info: (m) => write('INFO ', m),
    warn: (m) => write('WARN ', m),
    error: (m) => write('ERROR', m),
  };
}
