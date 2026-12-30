import type { ImportJobRow } from '@pokervision/database';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Empty, PageHeader, Pager, Panel } from '@/components/common';
import { Button } from '@/components/ui/button';
import { num, Table, Td, Th } from '@/components/ui/table';
import { useAction, useStatus } from '@/hooks/use-app';
import { api } from '@/services/api';
import { fileName, formatDateTime, plural } from '@/services/format';

const PAGE = 20;
const STATUS: Record<ImportJobRow['status'], { label: string; tone: 'neutral' | 'positive' | 'negative' | 'warning' }> = {
  queued: { label: 'Waiting', tone: 'neutral' },
  processing: { label: 'Importing', tone: 'warning' },
  done: { label: 'Imported', tone: 'positive' },
  failed: { label: 'Failed', tone: 'negative' },
};

export function Imports() {
  const status = useStatus();
  const [page, setPage] = useState(0);
  const [errorPage, setErrorPage] = useState(0);
  const jobs = useQuery({ queryKey: ['imports', 'jobs', page], queryFn: () => api.listJobs({ page, pageSize: PAGE }), placeholderData: keepPreviousData });
  const closed = status?.pokerStars === 'stopped';
  const errors = useQuery({ queryKey: ['data', 'errors', errorPage, status?.imports.errors], queryFn: () => api.listErrors({ page: errorPage, pageSize: PAGE }), enabled: closed });
  const run = useAction(() => api.importNow());
  const logs = useAction(() => api.openLogs());
  const queued = status?.imports.queued ?? 0;

  return (
    <>
      <PageHeader title="Imports">
        <Button variant="outline" onClick={() => logs.run()}>Open logs</Button>
        <Button disabled={queued === 0 || !closed || status?.imports.processing !== null} onClick={() => run.run()}>Import now</Button>
      </PageHeader>
      {queued > 0 && (
        <p className="mb-4 text-muted-foreground">
          {plural(queued, 'file')} waiting. {!closed ? 'They are imported once PokerStars is known to be closed.' : status?.settings.autoImport ? '' : 'Automatic imports are off, so choose Import now.'}
        </p>
      )}
      <div className="space-y-4">
        {closed && errors.data && errors.data.total > 0 && (
          <Panel title={`Hands that could not be read (${errors.data.total})`} flush>
            <ul className="divide-y">
              {errors.data.rows.map((e) => (
                <li key={e.id} className="px-4 py-2.5">
                  <details>
                    <summary className="cursor-pointer">
                      <span className="font-medium">{e.psHandId ? `Hand ${e.psHandId}` : 'Unrecognised text'}</span>
                      <span className="text-muted-foreground"> in {fileName(e.path)}, line {e.line}. {e.message}.</span>
                    </summary>
                    <pre className="mt-2 max-h-64 overflow-auto rounded bg-background p-3 font-mono text-xs text-muted-foreground select-text">{e.raw}</pre>
                  </details>
                </li>
              ))}
            </ul>
            <Pager page={errorPage} pageSize={PAGE} total={errors.data.total} onPage={setErrorPage} />
          </Panel>
        )}
        <Panel title="Files" flush>
          {jobs.data?.total === 0 ? (
            <Empty title="No files yet">{status?.settings.handHistoryDir ? 'New hand history files are listed here as PokerStars writes them.' : 'Choose your hand history folder in Settings first.'}</Empty>
          ) : (
            <>
              <Table>
                <thead><tr><Th>File</Th><Th>Status</Th><Th>Queued</Th><Th className={num}>New hands</Th><Th className={num}>Already stored</Th><Th className={num}>Skipped</Th><Th className={num}>Unreadable</Th><Th>Note</Th></tr></thead>
                <tbody>
                  {jobs.data?.rows.map((j) => (
                    <tr key={j.id}>
                      <Td className="max-w-72 truncate" title={j.path}>{fileName(j.path)}</Td>
                      <Td><Badge tone={STATUS[j.status].tone}>{STATUS[j.status].label}</Badge></Td>
                      <Td className="tabular-nums">{formatDateTime(j.enqueuedAt)}</Td>
                      <Td className={num}>{j.imported}</Td>
                      <Td className={num}>{j.duplicates}</Td>
                      <Td className={num}>{j.skipped}</Td>
                      <Td className={num}>{j.errors}</Td>
                      <Td className="max-w-64 truncate text-muted-foreground" title={j.message ?? undefined}>{j.message}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pager page={page} pageSize={PAGE} total={jobs.data?.total ?? 0} onPage={setPage} />
              <p className="px-3 py-2.5 text-[13px] text-muted-foreground">Skipped hands are ones you were not dealt into, and games other than Texas Hold'em.</p>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}
