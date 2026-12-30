import { cn } from '@/services/cn';

/** Four-color deck, so suits are told apart at a glance. */
const SUITS: Record<string, { symbol: string; name: string; color: string }> = {
  s: { symbol: '♠', name: 'spades', color: 'text-[#22262a]' },
  h: { symbol: '♥', name: 'hearts', color: 'text-[#c92a2e]' },
  d: { symbol: '♦', name: 'diamonds', color: 'text-[#1b64be]' },
  c: { symbol: '♣', name: 'clubs', color: 'text-[#0a7a1c]' },
};
const SIZES = { sm: 'h-6 w-[30px] text-[13px] rounded', md: 'h-9 w-11 text-lg rounded-md', lg: 'h-12 w-[58px] text-2xl rounded-md' };

export function PlayingCard({ card, size = 'sm' }: { card: string | null; size?: keyof typeof SIZES }) {
  const base = cn('inline-flex shrink-0 items-center justify-center font-semibold leading-none', SIZES[size]);
  if (!card) return <span role="img" aria-label="Unknown card" className={cn(base, 'border border-felt-edge bg-muted')} />;
  const suit = SUITS[card[1]!]!;
  const rank = card[0] === 'T' ? '10' : card[0];
  return (
    <span role="img" aria-label={`${rank} of ${suit.name}`} className={cn(base, 'bg-[#f3f4f2]', suit.color)}>
      <span className="tracking-tighter">{rank}</span>
      <span className="text-[0.85em]">{suit.symbol}</span>
    </span>
  );
}

export function Cards({ cards, size }: { cards: string | string[] | null; size?: keyof typeof SIZES }) {
  const list = typeof cards === 'string' ? cards.split(' ').filter(Boolean) : cards;
  if (!list || list.length === 0) return null;
  return (
    <span className="inline-flex gap-0.5">
      {list.map((c) => (
        <PlayingCard key={c} card={c} size={size} />
      ))}
    </span>
  );
}
