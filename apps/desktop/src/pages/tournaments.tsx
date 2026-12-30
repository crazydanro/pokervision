import { formatAmount } from '@pokervision/shared';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Empty, LoadError, Net, PageHeader, Pager, Panel, Stat } from '@/components/common';
import { HandsTable } from '@/features/hands-table';
import { finishText, TournamentsTable } from '@/features/tournaments-table';
import { useData } from '@/hooks/use-app';
import { api } from '@/services/api';
import { formatBuyIn, formatCount, formatDateTime, tournamentName } from '@/services/format';

const PAGE = 25;

export function Tournaments() {
  const [page, setPage] = useState(0);
  const { data, error } = useData(['tournaments', page], () => api.listTournaments({ page, pageSize: PAGE }));
  return (
    <>
      <PageHeader title="Tournaments" />
      <Panel flush>
        {error ? <LoadError error={error} /> : data?.total === 0 ? (
          <Empty title="No tournaments yet">Tournaments appear here once their hands are imported.</Empty>
        ) : data && (
          <>
            <TournamentsTable rows={data.rows} />
            <Pager page={page} pageSize={PAGE} total={data.total} onPage={setPage} />
          </>
        )}
      </Panel>
    </>
  );
}

export function TournamentPage() {
  const id = Number(useParams().id);
  const [page, setPage] = useState(0);
  const { data: t, error } = useData(['tournament', id], () => api.getTournament(id));
  const hands = useData(['hands', 'tournament', id, page], () => api.listHands({ tournamentId: id, direction: 'asc', page, pageSize: 50 }));
  const back = { to: '/tournaments', label: 'Tournaments' };
  if (error) return <LoadError error={error} />;
  if (t === undefined) return null;
  if (t === null) return <><PageHeader title="Tournament" back={back} /><Panel><Empty title="This tournament does not exist" /></Panel></>;
  return (
    <>
      <PageHeader title={tournamentName(t)} back={back} />
      <div className="space-y-4">
        <div className="grid grid-cols-5 gap-4">
          <Stat label="Finish" value={finishText(t)} note={t.status === 'unknown' ? 'No final result in the imported files' : undefined} />
          <Stat label="Result" value={<Net value={t.net} currency={t.currency} />} note={t.cost === null ? undefined : `Cost ${formatAmount(t.cost, t.currency)}`} />
          <Stat label="Buy-in" value={formatBuyIn(t)} note={t.entries > 1 ? `${t.entries} entries` : undefined} />
          <Stat label="Hands" value={formatCount(t.handCount)} note={`At ${t.tableCount} table${t.tableCount === 1 ? '' : 's'}`} />
          <Stat label="Last hand" value={formatDateTime(t.lastHandAt).split(', ')[1]} note={formatDateTime(t.lastHandAt).split(', ')[0]} />
        </div>
        {hands.data && (
          <Panel title="Hands" flush>
            <HandsTable rows={hands.data.rows} />
            <Pager page={page} pageSize={50} total={hands.data.total} onPage={setPage} />
          </Panel>
        )}
      </div>
    </>
  );
}
