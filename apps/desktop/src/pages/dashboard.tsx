import { Link } from 'react-router';
import { Empty, PageHeader, Panel, Stat } from '@/components/common';
import { ResultsChart } from '@/components/results-chart';
import { Button } from '@/components/ui/button';
import { SessionsTable } from '@/features/sessions-table';
import { useData, useStatus } from '@/hooks/use-app';
import { api } from '@/services/api';
import { formatCount, formatDecimal, plural } from '@/services/format';

export function Dashboard() {
  const status = useStatus();
  const sessions = useData(['sessions', 'recent'], () => api.listSessions({ pageSize: 5 }));
  const results = useData(['results', {}], () => api.cashResults({}));
  const cash = useData(['analysis', { format: 'cash' }], () => api.analyze({ format: 'cash' }));
  const tournaments = useData(['tournaments', 'count'], () => api.listTournaments({ pageSize: 1 }));
  if (!sessions.data || !results.data || !cash.data || !tournaments.data) return null;

  if (sessions.data.total === 0) {
    const ready = status?.settings.handHistoryDir;
    return (
      <>
        <PageHeader title="Dashboard" />
        <Panel>
          <Empty title={ready ? 'No hands imported yet' : 'Choose your hand history folder'}>
            <p>
              {ready
                ? 'Close PokerVision, play on PokerStars as usual, then close PokerStars and start PokerVision again. Your hands are imported by themselves.'
                : 'PokerVision reads the hand histories PokerStars saves on this computer. Tell it where they are to get started.'}
            </p>
            <Button asChild className="mt-4">
              <Link to={ready ? '/imports' : '/settings'}>{ready ? 'View imports' : 'Open settings'}</Link>
            </Button>
          </Empty>
        </Panel>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Dashboard" />
      <div className="space-y-4">
        <div className="grid grid-cols-4 gap-4">
          <Stat label="Cash hands" value={formatCount(cash.data.overall.hands)} />
          <Stat label="Cash win rate" value={cash.data.overall.bbPer100 === null ? '–' : `${formatDecimal(cash.data.overall.bbPer100)} bb`} note="Big blinds per 100 hands" />
          <Stat label="Sessions" value={formatCount(sessions.data.total)} />
          <Stat label="Tournaments" value={formatCount(tournaments.data.total)} />
        </div>
        {results.data.map((s) => (
          <Panel key={s.currency} title={`Cash results, ${s.currency}`}>
            <ResultsChart series={s} />
          </Panel>
        ))}
        <Panel
          title="Recent sessions"
          flush
          actions={sessions.data.total > 5 && <Link to="/sessions" className="text-[13px] text-primary hover:underline">All {plural(sessions.data.total, 'session')}</Link>}
        >
          <SessionsTable rows={sessions.data.rows} />
        </Panel>
      </div>
    </>
  );
}

