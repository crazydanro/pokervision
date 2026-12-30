import type { HandQuery } from '@pokervision/shared';
import { Empty, LoadError, PageHeader, Pager, Panel } from '@/components/common';
import { Input, Select } from '@/components/ui/controls';
import { DateFilters, GameFilters, PlayFilters, useFilterParams } from '@/features/filters';
import { HandsTable } from '@/features/hands-table';
import { useData } from '@/hooks/use-app';
import { api } from '@/services/api';

const PAGE = 50;
const SORTS: Record<string, { label: string; query: Pick<HandQuery, 'sort' | 'direction'> }> = {
  oldest: { label: 'Oldest first', query: { sort: 'playedAt', direction: 'asc' } },
  won: { label: 'Biggest wins', query: { sort: 'net', direction: 'desc' } },
  lost: { label: 'Biggest losses', query: { sort: 'net', direction: 'asc' } },
  pot: { label: 'Biggest pots', query: { sort: 'pot', direction: 'desc' } },
};

export function Hands() {
  const params = useFilterParams();
  const { filter, get, set } = params;
  const page = Number(get('page') ?? 0);
  const query: HandQuery = { ...filter, ...SORTS[get('sort') ?? '']?.query, page, pageSize: PAGE };
  const { data, error } = useData(['hands', query], () => api.listHands(query));
  return (
    <>
      <PageHeader title="Hands" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Search" placeholder="Hand number or table" className="w-52" value={get('q') ?? ''} onChange={(e) => set({ q: e.target.value })} />
        <GameFilters {...params} />
        <PlayFilters {...params} />
        <DateFilters {...params} />
        <Select label="Order" any="Newest first" value={get('sort')} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} onChange={(sort) => set({ sort })} />
      </div>
      <Panel flush>
        {error ? <LoadError error={error} /> : data?.total === 0 ? (
          <Empty title="No hands found">Change the filters, or import hand histories first.</Empty>
        ) : data && (
          <>
            <HandsTable rows={data.rows} />
            <Pager page={page} pageSize={PAGE} total={data.total} onPage={(p) => set({ page: p ? String(p) : undefined })} />
          </>
        )}
      </Panel>
    </>
  );
}
