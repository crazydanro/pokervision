import { execFile } from 'node:child_process';
import { join } from 'node:path';

/**
 * - running: a PokerStars process exists.
 * - stopped: PokerStars has completely exited.
 * - unknown: not checked yet, or the check failed. Treated like "running".
 */
export type PokerStarsState = 'running' | 'stopped' | 'unknown';

/** Lists the names of running processes. Rejects when they cannot be listed. */
export type ProcessLister = () => Promise<string[]>;

/** Reads process names only. PokerStars itself is never opened, inspected or touched. */
export const listProcesses: ProcessLister = () =>
  new Promise((resolve, reject) => {
    const windows = process.platform === 'win32';
    const file = windows ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tasklist.exe') : 'ps';
    const args = windows ? ['/FO', 'CSV', '/NH'] : ['-A', '-o', 'comm='];
    execFile(file, args, { windowsHide: true, timeout: 15_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      if (error) return reject(error);
      const names = stdout.split(/\r?\n/).map((l) => (windows ? (/^"([^"]+)"/.exec(l)?.[1] ?? '') : l.trim())).filter(Boolean);
      if (names.length === 0) reject(new Error('The process list is empty'));
      else resolve(names);
    });
  });

const isPokerStars = (name: string) => /^pokerstars/i.test(name.split(/[\\/]/).at(-1)!);

export class ProcessMonitor {
  state: PokerStarsState = 'unknown';
  private timer: NodeJS.Timeout | undefined;
  private clearChecks = 0;
  private pending: Promise<PokerStarsState> | undefined;

  constructor(
    private readonly list: ProcessLister,
    private readonly onChange: (state: PokerStarsState) => void,
    private readonly intervalMs = 3_000,
  ) {}

  start(): void {
    const tick = async () => {
      await this.check();
      this.timer = setTimeout(tick, this.intervalMs);
    };
    this.timer = setTimeout(tick, 0);
  }

  stop(): void {
    clearTimeout(this.timer);
  }

  /** Checks now. After PokerStars was seen, two clear checks in a row are needed before it counts as closed. */
  check(): Promise<PokerStarsState> {
    this.pending ??= this.list()
      .then<PokerStarsState, PokerStarsState>(
        (names) => {
          if (names.some(isPokerStars)) {
            this.clearChecks = 0;
            return 'running';
          }
          this.clearChecks++;
          return this.state === 'running' && this.clearChecks < 2 ? 'running' : 'stopped';
        },
        () => 'unknown',
      )
      .then((next) => {
        this.pending = undefined;
        const changed = next !== this.state;
        this.state = next;
        if (changed) this.onChange(next);
        return next;
      });
    return this.pending;
  }
}
