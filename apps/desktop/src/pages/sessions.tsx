import { useState } from 'react';
import { Empty, LoadError, PageHeader, Pager, Panel } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/controls';
import { SessionsTable } from '@/features/sessions-table';
import { useAction, useData } from '@/hooks/use-app';
import { api } from '@/services/api';

const PAGE = 25;

export function Sessions() {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(new Set<number>());
  const [merging, setMerging] = useState(false);
  const { data, error } = useData(['sessions', page], () => api.listSessions({ page, pageSize: PAGE }));
  const merge = useAction(async () => {
    await api.mergeSessions([...selected]);
    setSelected(new Set());
    setMerging(false);
  }, 'Sessions merged');

  const select = (id: number, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  };

  return (
    <>
      <PageHeader title="Sessions">
        {selected.size > 0 && (
          <Button variant="outline" disabled={selected.size < 2} onClick={() => setMerging(true)}>
            {selected.size < 2 ? 'Select another session to merge' : `Merge ${selected.size} sessions`}
          </Button>
        )}
      </PageHeader>
      <Panel flush>
        {error ? <LoadError error={error} /> : data?.total === 0 ? (
          <Empty title="No sessions yet">Sessions are created from your hands as soon as they are imported.</Empty>
        ) : data && (
          <>
            <SessionsTable rows={data.rows} selected={selected} onSelect={select} />
            <Pager page={page} pageSize={PAGE} total={data.total} onPage={setPage} />
          </>
        )}
      </Panel>
      <Dialog open={merging} onOpenChange={setMerging} title="Merge sessions" description="Everything from the first selected session to the last becomes one session, including any session in between. You can split it again later.">
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setMerging(false)}>Cancel</Button>
          <Button disabled={merge.pending} onClick={() => merge.run()}>Merge sessions</Button>
        </div>
      </Dialog>
    </>
  );
}
