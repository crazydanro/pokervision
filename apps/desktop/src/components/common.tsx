import { formatAmount } from '@pokervision/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/services/cn';
import { formatCount } from '@/services/format';
import { Button } from './ui/button';

export function PageHeader({ title, back, children }: { title: ReactNode; back?: { to: string; label: string }; children?: ReactNode }) {
  return (
    <header className="mb-6 flex min-h-9 items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-3.5" />
            {back.label}
          </Link>
        )}
        <h1 className="truncate text-xl font-semibold">{title}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </header>
  );
}

export function Panel({ title, actions, children, className, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn('rounded-lg border bg-card', className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2">
          <h2 className="font-semibold">{title}</h2>
          {actions}
        </div>
      )}
      <div className={cn(!flush && 'p-4', !flush && title && 'pt-1')}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="text-[13px] text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      {note && <div className="mt-0.5 text-xs text-muted-foreground">{note}</div>}
    </div>
  );
}

/** A signed result. The sign carries the meaning; color only supports it. */
export function Net({ value, currency, className }: { value: number | null; currency: string | null; className?: string }) {
  if (value === null) return <span className={cn('text-muted-foreground', className)} title="The result is not stated in the imported files">Unknown</span>;
  return (
    <span className={cn(value > 0 && 'text-positive', value < 0 && 'text-negative', className)}>
      {formatAmount(value, currency, { sign: true })}
    </span>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warning' | 'positive' | 'negative' }) {
  const tones = {
    neutral: 'bg-muted text-muted-foreground',
    warning: 'bg-warning/15 text-warning',
    positive: 'bg-positive/15 text-positive',
    negative: 'bg-negative/15 text-negative',
  };
  return <span className={cn('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-14 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-1.5 max-w-md text-muted-foreground">{children}</div>}
    </div>
  );
}

export function LoadError({ error }: { error: Error }) {
  return <Empty title="This could not be loaded">{error.message}</Empty>;
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  if (total <= pageSize) return null;
  const last = Math.ceil(total / pageSize) - 1;
  return (
    <div className="flex items-center justify-end gap-2 px-3 py-2 text-[13px] text-muted-foreground">
      <span className="tabular-nums">
        {formatCount(page * pageSize + 1)}–{formatCount(Math.min(total, (page + 1) * pageSize))} of {formatCount(total)}
      </span>
      <Button variant="ghost" size="icon" className="size-8" aria-label="Previous page" disabled={page === 0} onClick={() => onPage(page - 1)}>
        <ChevronLeft />
      </Button>
      <Button variant="ghost" size="icon" className="size-8" aria-label="Next page" disabled={page >= last} onClick={() => onPage(page + 1)}>
        <ChevronRight />
      </Button>
    </div>
  );
}
