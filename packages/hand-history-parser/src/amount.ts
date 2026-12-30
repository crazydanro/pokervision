const SYMBOL_TO_CODE: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP' };

/** Source for an amount with an optional currency symbol, for use inside larger patterns. */
export const AMOUNT = '[$€£]?[\\d,]+(?:\\.\\d+)?';

export function currencyOf(text: string): string | null {
  const code = /\b(USD|EUR|GBP|CAD|INR|SEK|CNY)\b/.exec(text)?.[1];
  if (code) return code;
  const symbol = /[$€£]/.exec(text)?.[0];
  return symbol ? SYMBOL_TO_CODE[symbol]! : null;
}

/** Converts to integer units without going through floating point. */
export function toUnits(text: string, isMoney: boolean): number {
  const [whole = '0', fraction = ''] = text.replace(/[^\d.]/g, '').split('.');
  if (!isMoney) return Number(whole);
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2));
}
