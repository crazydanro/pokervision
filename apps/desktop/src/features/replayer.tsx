import type { ReplayPlayer, ReplayStep } from '@pokervision/poker-engine';
import { formatAmount, type ParsedHand } from '@pokervision/shared';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Cards } from '@/components/cards';
import { Button } from '@/components/ui/button';
import { cn } from '@/services/cn';

const STREET_NAMES = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River', showdown: 'Showdown' };

export function Replayer({ hand, steps }: { hand: ParsedHand; steps: ReplayStep[] }) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = steps.length - 1;
  const step = steps[at]!;
  const go = (to: number) => {
    setPlaying(false);
    setAt(Math.max(0, Math.min(last, to)));
  };

  useEffect(() => {
    if (!playing) return;
    if (at === last) return setPlaying(false);
    const timer = setTimeout(() => setAt(at + 1), 1100);
    return () => clearTimeout(timer);
  }, [playing, at, last]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, button, [role=dialog]') && e.key === ' ') return;
      if (e.key === 'ArrowRight') go(at + 1);
      else if (e.key === 'ArrowLeft') go(at - 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(last);
      else if (e.key === ' ') setPlaying((p) => !p);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_17rem] gap-4">
      <div className="rounded-lg border bg-card p-4">
        <TableView hand={hand} step={step} isOver={at === last && step.pot > 0 && step.pot === hand.rake} />
        <div className="mt-4 flex items-center gap-1.5">
          <Button variant="ghost" size="icon" aria-label="First step" disabled={at === 0} onClick={() => go(0)}><ChevronFirst /></Button>
          <Button variant="ghost" size="icon" aria-label="Previous step" disabled={at === 0} onClick={() => go(at - 1)}><ChevronLeft /></Button>
          <Button size="icon" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (at === last) setAt(0); setPlaying(!playing); }}>
            {playing ? <Pause /> : <Play />}
          </Button>
          <Button variant="ghost" size="icon" aria-label="Next step" disabled={at === last} onClick={() => go(at + 1)}><ChevronRight /></Button>
          <Button variant="ghost" size="icon" aria-label="Last step" disabled={at === last} onClick={() => go(last)}><ChevronLast /></Button>
          <input type="range" min={0} max={last} value={at} aria-label="Position in the hand" onChange={(e) => go(Number(e.target.value))} className="mx-2 flex-1 accent-primary" />
          <span className="w-16 text-right text-[13px] text-muted-foreground tabular-nums">{at + 1} of {steps.length}</span>
        </div>
      </div>
      <ActionLog steps={steps} at={at} hero={hand.hero} onSelect={go} />
    </div>
  );
}

/** Once every pot is awarded, what is left in the middle is the rake. */
function TableView({ hand, step, isOver }: { hand: ParsedHand; step: ReplayStep; isOver: boolean }) {
  // The user always sits at the bottom, with the others clockwise from there.
  const hero = step.players.findIndex((p) => p.isHero);
  const seated = [...step.players.slice(hero), ...step.players.slice(0, hero)];
  return (
    <div className="relative mx-auto aspect-[16/9] max-w-4xl" data-testid="table">
      <div className="absolute inset-x-[11%] inset-y-[17%] rounded-[999px] border-4 border-felt-edge bg-felt" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
        <div className="flex h-12 items-center">
          {step.board.length > 0 ? <Cards cards={step.board} size="lg" /> : <span className="text-foreground/70">Preflop</span>}
        </div>
        {step.secondBoard && <Cards cards={step.secondBoard} size="md" />}
        <div className="text-sm text-foreground/90 tabular-nums">{isOver ? 'Rake' : 'Pot'} {formatAmount(step.pot, hand.currency)}</div>
      </div>
      {seated.map((p, i) => {
        const angle = Math.PI / 2 + (i * 2 * Math.PI) / seated.length;
        const position = (rx: number, ry: number) => ({ left: `${50 + rx * Math.cos(angle)}%`, top: `${50 + ry * Math.sin(angle)}%` });
        return (
          <div key={p.seat}>
            <Seat player={p} hand={hand} active={step.actor === p.name} style={position(42, 41)} />
            {p.bet > 0 && (
              <div className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/45 px-2 py-0.5 text-xs font-medium tabular-nums" style={position(25, 20)}>
                {formatAmount(p.bet, hand.currency)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Seat({ player: p, hand, active, style }: { player: ReplayPlayer; hand: ParsedHand; active: boolean; style: React.CSSProperties }) {
  const position = hand.players.find((h) => h.seat === p.seat)?.position;
  const out = p.folded || !p.dealtIn;
  return (
    <div className="absolute w-36 -translate-x-1/2 -translate-y-1/2 text-center" style={style}>
      <div className="mb-1 flex h-9 justify-center">
        {p.dealtIn && !(p.folded && !p.isHero) && (
          <span className={cn(p.folded && 'opacity-40')}>{p.cards ? <Cards cards={p.cards} size="md" /> : <HiddenCards />}</span>
        )}
      </div>
      <div className={cn('rounded-md border bg-popover px-2 py-1 leading-tight', active && 'border-primary ring-1 ring-primary', out && 'opacity-50')}>
        <div className="flex items-center justify-center gap-1.5">
          <span className="truncate text-[13px] font-medium" title={p.name}>{p.name}</span>
          {position && <span className="text-[11px] text-muted-foreground">{position}</span>}
        </div>
        <div className="text-[13px] tabular-nums">{formatAmount(p.stack, hand.currency)}{p.allIn && <span className="ml-1 text-warning">All-in</span>}</div>
        <div className="truncate text-[11px] text-muted-foreground" title={p.lastAction ?? undefined}>
          {!p.dealtIn ? 'Sitting out' : (p.ranking ?? p.lastAction ?? '\u00a0')}
        </div>
      </div>
    </div>
  );
}

const HiddenCards = () => (
  <span role="img" aria-label="Cards not revealed" className="inline-flex gap-0.5">
    {[0, 1].map((i) => <span key={i} className="h-9 w-7 rounded-md border border-felt-edge bg-muted" />)}
  </span>
);

function ActionLog({ steps, at, hero, onSelect }: { steps: ReplayStep[]; at: number; hero: string; onSelect: (i: number) => void }) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Chromium returns a promise here, which must not be mistaken for a cleanup function.
    void current.current?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  return (
    <div className="relative rounded-lg border bg-card">
      <ol className="absolute inset-0 overflow-y-auto p-2" aria-label="Actions">
        {steps.map((s, i) => (
          <li key={i}>
            {s.street !== steps[i - 1]?.street && <div className="px-2 pt-3 pb-1 text-xs font-semibold text-muted-foreground">{STREET_NAMES[s.street]}</div>}
            <button ref={i === at ? current : undefined} aria-current={i === at ? 'step' : undefined} onClick={() => onSelect(i)} className={cn('w-full rounded px-2 py-1 text-left text-[13px] hover:bg-muted', i === at && 'bg-primary/20', i > at && 'text-muted-foreground')}>
              {s.actor && <span className={cn('font-medium', s.actor === hero && 'text-primary')}>{s.actor} </span>}
              {s.description}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
