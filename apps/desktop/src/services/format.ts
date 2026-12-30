import { formatAmount } from '@pokervision/shared';

const dateTime = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const date = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export const formatDateTime = (ms: number) => dateTime.format(ms);
export const formatDate = (ms: number) => date.format(ms);
export const formatTime = (ms: number) => time.format(ms);

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return 'Under 1 min';
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

export const formatPercent = (value: number | null) => (value === null ? '–' : `${(value * 100).toFixed(1)}%`);
export const formatDecimal = (value: number | null, digits = 1) => (value === null ? '–' : value.toFixed(digits));
export const formatCount = (value: number) => value.toLocaleString('en-US');

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

export function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

export function formatBuyIn(t: { buyIn: number | null; bounty: number | null; fee: number | null; currency: string | null; isFreeroll: boolean }): string {
  if (t.isFreeroll) return 'Freeroll';
  if (t.buyIn === null) return 'Unknown';
  return formatAmount(t.buyIn + (t.bounty ?? 0) + (t.fee ?? 0), t.currency);
}

export const fileName = (path: string) => path.split(/[\\/]/).at(-1) ?? path;
export const tournamentName = (t: { name: string | null; psTournamentId: string }) => t.name ?? `Tournament ${t.psTournamentId}`;
export const sessionName = (s: { name: string | null; startedAt: number }) => s.name ?? `Session of ${formatDate(s.startedAt)}`;
