const SYMBOLS: Record<string, string> = { USD: '$', EUR: '€', GBP: '£' };

/** Formats a cent amount. Without a currency the amount is a chip count. */
export function formatAmount(amount: number, currency: string | null, options: { sign?: boolean } = {}): string {
  const sign = amount < 0 ? '-' : options.sign && amount > 0 ? '+' : '';
  const abs = Math.abs(amount);
  if (!currency) return sign + abs.toLocaleString('en-US');
  const value = (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const symbol = SYMBOLS[currency];
  return symbol ? `${sign}${symbol}${value}` : `${sign}${value} ${currency}`;
}

export function formatStakes(sb: number, bb: number, currency: string | null): string {
  return `${formatAmount(sb, currency)}/${formatAmount(bb, currency)}`;
}
