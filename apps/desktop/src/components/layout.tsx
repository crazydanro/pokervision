import { BarChart3, FolderInput, Layers, LayoutDashboard, Lock, Settings2, Spade, Trophy } from 'lucide-react';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useAppEvents, useNotice, useStatus } from '@/hooks/use-app';
import { cn } from '@/services/cn';
import { fileName, plural } from '@/services/format';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/sessions', label: 'Sessions', icon: Layers },
  { to: '/hands', label: 'Hands', icon: Spade },
  { to: '/tournaments', label: 'Tournaments', icon: Trophy },
  { to: '/analysis', label: 'Analysis', icon: BarChart3 },
  { to: '/imports', label: 'Imports', icon: FolderInput },
  { to: '/settings', label: 'Settings', icon: Settings2 },
];
/** Pages without hand data stay available while PokerStars is running. */
const ALWAYS_OPEN = ['/imports', '/settings'];

export function Layout() {
  useAppEvents();
  const status = useStatus();
  const notice = useNotice();
  const client = useQueryClient();
  const { pathname } = useLocation();
  const locked = status !== undefined && status.pokerStars !== 'stopped';

  // Hand data is dropped from memory as well as from view.
  useEffect(() => {
    if (locked) client.removeQueries({ queryKey: ['data'] });
  }, [locked, client]);

  return (
    <div className="flex h-full select-none">
      <nav className="flex w-52 shrink-0 flex-col border-r bg-card p-3" aria-label="Main">
        <div className="flex items-center gap-2 px-2 pt-1 pb-5 text-base font-semibold">
          <Spade className="size-5 fill-primary text-primary" />
          PokerVision
        </div>
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cn('mb-0.5 flex h-9 items-center gap-2.5 rounded-md px-2.5 text-muted-foreground hover:bg-muted hover:text-foreground', isActive && 'bg-muted font-medium text-foreground')}>
            <Icon className="size-4" />
            {label}
          </NavLink>
        ))}
        {status && <StatusNote status={status} />}
      </nav>
      <main className="min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]" key={pathname}>
        <div className="mx-auto max-w-7xl px-6 py-6">
          {!status ? null : locked && !ALWAYS_OPEN.includes(pathname) ? <Locked state={status.pokerStars} /> : <Outlet />}
        </div>
      </main>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center">
        {notice && <div className={cn('max-w-xl rounded-md border bg-popover px-4 py-2.5 shadow-lg', notice.kind === 'error' && 'border-negative/60')}>{notice.text}</div>}
      </div>
    </div>
  );
}

type Status = NonNullable<ReturnType<typeof useStatus>>;

function StatusNote({ status: { pokerStars, imports } }: { status: Status }) {
  const [title, note] =
    pokerStars === 'running' ? ['PokerStars is open', imports.queued > 0 ? `${plural(imports.queued, 'file')} waiting` : 'Imports are paused']
    : pokerStars === 'unknown' ? ['Checking for PokerStars', 'Imports are paused']
    : imports.processing ? ['Importing', fileName(imports.processing)]
    : imports.watchError ? ['Monitoring problem', imports.watchError]
    : !imports.watching ? ['No folder chosen', 'Choose one in Settings']
    : imports.queued > 0 ? ['Files waiting', plural(imports.queued, 'file')]
    : ['Up to date', 'Monitoring folder'];
  const tone = pokerStars !== 'stopped' || imports.processing ? 'bg-warning' : imports.watchError || !imports.watching ? 'bg-negative' : 'bg-positive';
  return (
    <div className="mt-auto flex gap-2.5 rounded-md bg-background px-3 py-2.5" role="status">
      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', tone)} />
      <div className="min-w-0 text-[13px]">
        <div className="font-medium">{title}</div>
        <div className="truncate text-muted-foreground" title={note}>{note}</div>
      </div>
    </div>
  );
}

function Locked({ state }: { state: Status['pokerStars'] }) {
  return (
    <div className="mx-auto max-w-md pt-[22vh] text-center">
      <Lock className="mx-auto size-7 text-muted-foreground" />
      <h1 className="mt-4 text-lg font-semibold">{state === 'running' ? 'Locked while PokerStars is open' : 'Checking whether PokerStars is open'}</h1>
      <p className="mt-2 text-muted-foreground">
        {state === 'running'
          ? 'PokerVision is for review after you play. PokerStars does not allow hand analysis tools while its software is open, so your hands come back when you close it.'
          : 'Your hands appear once PokerVision has confirmed that PokerStars is closed. If this message stays, open the logs from the Imports page.'}
      </p>
    </div>
  );
}
