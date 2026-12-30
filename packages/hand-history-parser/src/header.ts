import type { BettingType, HandErrorCode, HandTournament } from '@pokervision/shared';
import { AMOUNT, currencyOf, toUnits } from './amount';
import { parseTimestamp } from './timestamp';

export class HandError extends Error {
  constructor(
    readonly code: HandErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Thrown for valid hands of a game PokerVision does not cover. */
export class UnsupportedVariant extends Error {}

export interface Header {
  handId: string;
  isZoom: boolean;
  bettingType: BettingType;
  /** Raw blinds text, e.g. "$0.01/$0.02 USD" or "10/20". */
  smallBlind: string;
  bigBlind: string;
  ante: string | null;
  currency: string | null;
  tournament: HandTournament | null;
  playedAt: number;
  timestampRaw: string;
  ambiguousTime: boolean;
}

const BETTING: Record<string, BettingType> = {
  'No Limit': 'no-limit',
  'Pot Limit': 'pot-limit',
  Limit: 'fixed-limit',
};

export function parseHeader(line: string): Header {
  const start = /^PokerStars (.*?)(?:Hand|Game) #(\d+):\s*(.*)$/.exec(line);
  if (!start) throw new HandError('INVALID_HEADER', 'The first line is not a PokerStars hand header');
  const [, prefix = '', handId = '', rest = ''] = start;

  const game = /(?:^|\s)(Hold'em) (No Limit|Pot Limit|Limit)\b/.exec(rest);
  if (!game || /6\+ Hold'em/.test(rest)) {
    throw new UnsupportedVariant();
  }

  const stampStart = rest.search(/\d{4}\/\d{1,2}\/\d{1,2} /);
  const timestampRaw = stampStart === -1 ? '' : rest.slice(stampStart).trim();
  const time = parseTimestamp(timestampRaw);
  if (!time) throw new HandError('INVALID_TIMESTAMP', `Unreadable timestamp or unknown time zone: "${timestampRaw}"`);

  const afterGame = rest.slice(game.index + game[0].length, stampStart);
  const blinds = new RegExp(`\\((${AMOUNT})/(${AMOUNT})([^)]*)\\)`).exec(afterGame);
  if (!blinds) throw new HandError('INVALID_HEADER', 'No blinds found in the hand header');

  const tournamentMatch = /Tournament #(\d+),?\s*/.exec(rest.slice(0, game.index));
  let tournament: HandTournament | null = null;
  if (tournamentMatch) {
    const buyInText = rest.slice(tournamentMatch.index + tournamentMatch[0].length, game.index + 1);
    tournament = {
      id: tournamentMatch[1]!,
      name: null,
      ...parseBuyIn(buyInText),
      level: /(?:Match Round [IVXLCDM]+, )?Level [IVXLCDM\d]+/.exec(afterGame)?.[0] ?? null,
    };
  }

  return {
    handId,
    isZoom: /Zoom/.test(prefix) || /Zoom/.test(rest.slice(0, game.index)),
    bettingType: BETTING[game[2]!]!,
    smallBlind: blinds[1]!,
    bigBlind: blinds[2]!,
    ante: new RegExp(`Ante (${AMOUNT})`, 'i').exec(blinds[3]!)?.[1] ?? null,
    currency: tournament ? null : currencyOf(blinds[0]),
    tournament,
    playedAt: time.utc,
    timestampRaw,
    ambiguousTime: time.ambiguous,
  };
}

/** Reads "$10+$1 USD", "$5+$5+$1 USD" (buy-in + bounty + fee) and "Freeroll". */
export function parseBuyIn(text: string): Pick<HandTournament, 'buyIn' | 'bounty' | 'fee' | 'currency' | 'isFreeroll'> {
  if (/Freeroll/i.test(text)) return { buyIn: 0, bounty: null, fee: 0, currency: null, isFreeroll: true };
  const parts = new RegExp(`${AMOUNT}(?:\\s*[+/]\\s*${AMOUNT}){0,2}`).exec(text)?.[0].split(/\s*[+/]\s*/);
  const currency = currencyOf(text);
  const none = { buyIn: null, bounty: null, fee: null, currency, isFreeroll: false };
  // Buy-ins paid in play chips or tickets are not money and are left unknown.
  if (!parts || !currency) return none;
  const units = parts.map((p) => toUnits(p, true));
  if (units.length === 3) return { ...none, buyIn: units[0]!, bounty: units[1]!, fee: units[2]! };
  return { ...none, buyIn: units[0]!, fee: units[1] ?? null };
}
