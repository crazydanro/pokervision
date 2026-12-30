import { constants } from 'node:fs';
import { access, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

export type DirectoryCheck = { ok: true; textFiles: number } | { ok: false; reason: string };

export async function checkDirectory(path: string): Promise<DirectoryCheck> {
  try {
    if (!(await stat(path)).isDirectory()) return { ok: false, reason: 'This is not a folder' };
    await access(path, constants.R_OK);
    const entries = await readdir(path, { recursive: true });
    return { ok: true, textFiles: entries.filter((e) => /\.txt$/i.test(e)).length };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return { ok: false, reason: 'This folder does not exist' };
    if (code === 'EACCES' || code === 'EPERM') return { ok: false, reason: 'PokerVision does not have permission to read this folder' };
    return { ok: false, reason: `This folder cannot be read (${code ?? 'unknown error'})` };
  }
}

/**
 * Looks for "PokerStars*\HandHistory" where PokerStars usually keeps it. Regional
 * clients use names such as PokerStars.EU, so the folder names are matched, not assumed.
 */
export async function detectHandHistoryDirs(env: NodeJS.ProcessEnv = process.env): Promise<string[]> {
  const roots = [env.LOCALAPPDATA, env.APPDATA, env.ProgramFiles, env['ProgramFiles(x86)']].filter((r) => r !== undefined);
  const found: string[] = [];
  for (const root of new Set(roots)) {
    const entries = await readdir(root).catch(() => []);
    for (const name of entries.filter((e) => /^PokerStars/i.test(e))) {
      const candidate = join(root, name, 'HandHistory');
      if ((await checkDirectory(candidate)).ok) found.push(candidate);
    }
  }
  return found;
}
