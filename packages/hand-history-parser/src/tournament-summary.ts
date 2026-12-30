import type { TournamentSummary } from '@pokervision/shared';
import { AMOUNT, currencyOf, toUnits } from './amount';
import { parseBuyIn } from './header';

const HEADER_RE = /^PokerStars Tournament #(\d+), .*Hold'em/;

export const isTournamentSummary = (text: string) => /^PokerStars Tournament #\d+/.test(text.replace(/^\uFEFF/, ''));

/**
 * Reads the optional "Tournament Summary" files. Only the user's own result is
 * taken from them; the standings of other players are not extracted.
 */
export function parseTournamentSummary(content: string): TournamentSummary | null {
  const raw = content.replace(/^\uFEFF/, '').trim();
  const lines = raw.split(/\r?\n/).map((l) => l.trim());
  const header = HEADER_RE.exec(lines[0] ?? '');
  if (!header) return null;
  const find = (re: RegExp) => lines.map((l) => re.exec(l)).find(Boolean) ?? null;

  const buyInLine = lines.find((l) => l.startsWith('Buy-In:')) ?? (lines.some((l) => /^Freeroll/i.test(l)) ? 'Freeroll' : '');
  const { buyIn, bounty, fee, currency } = parseBuyIn(buyInLine);
  const pool = find(new RegExp(`^Total Prize Pool: (${AMOUNT}.*)$`))?.[1];
  const place = find(/^You finished in (\d+)(?:st|nd|rd|th) place/)?.[1];

  // The standing at the user's own place carries the prize: "  3: name (Country), $12.10 (12%)".
  let heroPrize: number | null = null;
  if (place) {
    const standing = lines.find((l) => l.startsWith(`${place}: `));
    const prize = standing && new RegExp(`\\), ([$€£][\\d,.]+) \\(`).exec(standing)?.[1];
    if (prize) heroPrize = toUnits(prize, true);
    else if (standing && /\),?\s*$/.test(standing)) heroPrize = 0;
  }

  return {
    tournamentId: header[1]!,
    buyIn,
    bounty,
    fee,
    currency: currency ?? (pool ? currencyOf(pool) : null),
    entrants: Number(find(/^(\d+) players$/)?.[1]) || null,
    prizePool: pool && currencyOf(pool) ? toUnits(new RegExp(AMOUNT).exec(pool)![0], true) : null,
    heroPlace: place ? Number(place) : null,
    heroPrize,
    raw,
  };
}
