import { formatStakes, POSITIONS, type HandFilter, type Position } from '@pokervision/shared';
import { useSearchParams } from 'react-router';
import { Input, Select } from '@/components/ui/controls';
import { useData } from '@/hooks/use-app';
import { api } from '@/services/api';

/** Filters live in the address, so going back from a hand restores them. */
export function useFilterParams() {
  const [params, setParams] = useSearchParams();
  const get = (key: string) => params.get(key) ?? undefined;
  const set = (changes: Record<string, string | undefined>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('page');
        for (const [k, v] of Object.entries(changes)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );
  /** Local midnight at the start of the day, optionally of the day after. */
  const day = (key: string, plusDays = 0) => {
    const [y, m, d] = (get(key) ?? '').split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d + plusDays).getTime() : undefined;
  };
  const filter: HandFilter = {
    format: get('format') as HandFilter['format'],
    cashGameId: get('stakes') ? Number(get('stakes')) : undefined,
    position: get('position') as Position | undefined,
    result: get('result') as HandFilter['result'],
    showdown: get('showdown') ? get('showdown') === 'yes' : undefined,
    from: day('from'),
    to: day('to', 1),
    search: get('q'),
  };
  return { filter, get, set };
}

type Params = ReturnType<typeof useFilterParams>;

export function GameFilters({ get, set }: Params) {
  const stakes = useData(['cash-games'], () => api.listCashGames());
  return (
    <>
      <Select label="Game" any="All games" value={get('format')} options={[{ value: 'cash', label: 'Cash games' }, { value: 'tournament', label: 'Tournaments' }]} onChange={(format) => set({ format, ...(format === 'tournament' ? { stakes: undefined } : {}) })} />
      {get('format') !== 'tournament' && (
        <Select label="Stakes" any="Any stakes" value={get('stakes')} options={(stakes.data ?? []).map((g) => ({ value: String(g.id), label: formatStakes(g.smallBlind, g.bigBlind, g.currency) + (g.currency ? '' : ' play chips') }))} onChange={(v) => set({ stakes: v })} />
      )}
    </>
  );
}

export function DateFilters({ get, set }: Params) {
  return (
    <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
      <label className="flex items-center gap-2">From<Input type="date" value={get('from') ?? ''} max={get('to')} onChange={(e) => set({ from: e.target.value })} /></label>
      <label className="flex items-center gap-2">to<Input type="date" value={get('to') ?? ''} min={get('from')} onChange={(e) => set({ to: e.target.value })} /></label>
    </div>
  );
}

export function PlayFilters({ get, set }: Params) {
  return (
    <>
      <Select label="Position" any="Any position" value={get('position')} options={POSITIONS.map((p) => ({ value: p, label: p }))} onChange={(v) => set({ position: v })} />
      <Select label="Result" any="Any result" value={get('result')} options={[{ value: 'won', label: 'Won' }, { value: 'lost', label: 'Lost' }]} onChange={(v) => set({ result: v })} />
      <Select label="Showdown" any="With or without showdown" value={get('showdown')} options={[{ value: 'yes', label: 'Went to showdown' }, { value: 'no', label: 'No showdown' }]} onChange={(v) => set({ showdown: v })} />
    </>
  );
}
