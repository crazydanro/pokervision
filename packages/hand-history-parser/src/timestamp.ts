/** Zone abbreviations PokerStars writes, mapped to IANA zones. */
const ZONES: Record<string, string> = {
  ET: 'America/New_York',
  EST: 'America/New_York',
  EDT: 'America/New_York',
  CET: 'Europe/Paris',
  CEST: 'Europe/Paris',
  EET: 'Europe/Bucharest',
  EEST: 'Europe/Bucharest',
  WET: 'Europe/Lisbon',
  WEST: 'Europe/Lisbon',
  UTC: 'UTC',
  GMT: 'UTC',
  BST: 'Europe/London',
  MSK: 'Europe/Moscow',
  BRT: 'America/Sao_Paulo',
};

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Offset of a zone from UTC, in milliseconds, at a given instant. */
function offsetAt(zone: string, utc: number): number {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(zone, formatter);
  }
  const part: Record<string, number> = {};
  for (const { type, value } of formatter.formatToParts(utc)) part[type] = Number(value);
  return Date.UTC(part.year!, part.month! - 1, part.day!, part.hour!, part.minute!, part.second!) - utc;
}

/** Every instant that shows this wall-clock time in the zone: two when clocks go back, none when they skip it. */
function instantsFor(wallClock: number, zone: string): number[] {
  const day = 86_400_000;
  const offsets = new Set([offsetAt(zone, wallClock - day), offsetAt(zone, wallClock + day)]);
  return [...offsets]
    .map((offset) => wallClock - offset)
    .filter((utc) => utc + offsetAt(zone, utc) === wallClock)
    .sort((a, b) => a - b);
}

export interface ParsedTimestamp {
  utc: number;
  ambiguous: boolean;
}

const STAMP_RE = /(\d{4})\/(\d{1,2})\/(\d{1,2}) (\d{1,2}):(\d{2}):(\d{2}) ([A-Z]{2,5})/g;

/**
 * Parses "2022/02/13 15:45:04 ET" and "2022/02/13 21:45:04 CET [2022/02/13 15:45:04 ET]".
 * When both a local and an ET time are present, they are used together to settle
 * the hour that repeats when daylight saving time ends.
 */
export function parseTimestamp(text: string): ParsedTimestamp | null {
  const candidates: number[][] = [];
  for (const m of text.matchAll(STAMP_RE)) {
    const zone = ZONES[m[7]!];
    if (!zone) continue;
    const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number];
    const wallClock = Date.UTC(y, mo - 1, d, h, mi, s);
    const check = new Date(wallClock);
    if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return null;
    const instants = instantsFor(wallClock, zone);
    if (instants.length > 0) candidates.push(instants);
  }
  // PokerStars puts ET last and it is the authoritative time.
  const primary = candidates.at(-1);
  if (!primary) return null;
  if (primary.length === 1) return { utc: primary[0]!, ambiguous: false };
  const local = candidates[0]!;
  const agreed = primary.filter((utc) => local.includes(utc));
  return agreed.length === 1 ? { utc: agreed[0]!, ambiguous: false } : { utc: primary[0]!, ambiguous: true };
}
