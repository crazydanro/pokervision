import type { HandParseError, ParsedHand, SkippedHand } from '@pokervision/shared';
import { HandError, UnsupportedVariant } from './header';
import { parseHand } from './parse-hand';
import { splitHands, type HandRecord } from './split';

export { decodeFile, splitHands, type HandRecord } from './split';
export { parseHand } from './parse-hand';
export { isTournamentSummary, parseTournamentSummary } from './tournament-summary';

export type RecordResult =
  | { status: 'parsed'; hand: ParsedHand; line: number }
  | { status: 'skipped'; skipped: SkippedHand }
  | { status: 'failed'; error: HandParseError };

/** Parses one record. Never throws: every problem becomes a structured error. */
export function parseRecord(record: HandRecord): RecordResult {
  const { text, line } = record;
  const handId = /^PokerStars .*?(?:Hand|Game) #(\d+)/.exec(text)?.[1] ?? null;
  const fail = (code: HandParseError['code'], message: string): RecordResult => ({
    status: 'failed',
    error: { code, message, handId, line, raw: text },
  });
  if (handId === null) return fail('UNRECOGNIZED_TEXT', 'This text does not start with a PokerStars hand header');
  const skip = (reason: SkippedHand['reason']): RecordResult => ({ status: 'skipped', skipped: { reason, handId, line } });
  try {
    const outcome = parseHand(text);
    return outcome.status === 'parsed' ? { ...outcome, line } : skip('HERO_NOT_DEALT');
  } catch (error) {
    if (error instanceof UnsupportedVariant) return skip('UNSUPPORTED_VARIANT');
    // The text of a complete hand the user only observed is not kept, even when it is malformed.
    if (text.includes('*** SUMMARY ***') && !/^Dealt to /m.test(text)) return skip('HERO_NOT_DEALT');
    if (error instanceof HandError) return fail(error.code, error.message);
    return fail('INTERNAL_ERROR', error instanceof Error ? error.message : String(error));
  }
}

export interface FileParseResult {
  hands: ParsedHand[];
  skipped: SkippedHand[];
  errors: HandParseError[];
}

export function parseHands(content: string): FileParseResult {
  const result: FileParseResult = { hands: [], skipped: [], errors: [] };
  for (const record of splitHands(content)) {
    const r = parseRecord(record);
    if (r.status === 'parsed') result.hands.push(r.hand);
    else if (r.status === 'skipped') result.skipped.push(r.skipped);
    else result.errors.push(r.error);
  }
  return result;
}
