import type { StatLine } from '@pokervision/database';
import { formatStakes, POSITIONS } from '@pokervision/shared';
import type { ReactNode } from 'react';
import { Empty, LoadError, Net, PageHeader, Panel, Stat } from '@/components/common';
import { ResultsChart } from '@/components/results-chart';
import { num, Table, Td, Th } from '@/components/ui/table';
import { DateFilters, GameFilters, useFilterParams } from '@/features/filters';
import { useData } from '@/hooks/use-app';
import { api } from '@/services/api';
import { formatCount, formatDecimal, formatPercent } from '@/services/format';

export function AnalysisPage() {
  const params = useFilterParams();
  const { filter } = params;
  const { data, error } = useData(['analysis', filter], () => api.analyze(filter));
  const results = useData(['results', filter], () => api.cashResults(filter));
  const rates = data?.overall.rates;
  return (
    <>
      <PageHeader title="Analysis">
        <GameFilters {...params} />
        <DateFilters {...params} />
      </PageHeader>
      {error ? <LoadError error={error} /> : data?.overall.hands === 0 ? (
        <Panel><Empty title="No hands to analyse">Change the filters, or import hand histories first.</Empty></Panel>
      ) : data && rates && (
        <div className="space-y-4">
          <div className="grid grid-cols-4 gap-4">
            <Stat label="Hands" value={formatCount(data.overall.hands)} note={data.overall.unknownResults > 0 ? `${data.overall.unknownResults} without a known result` : undefined} />
            <Stat label="Win rate" value={`${formatDecimal(data.overall.bbPer100)} bb`} note="Big blinds per 100 hands" />
            <Stat label="VPIP" value={formatPercent(rates.vpip)} note="Chose to put money in preflop" />
            <Stat label="PFR" value={formatPercent(rates.pfr)} note="Raised preflop" />
            <Stat label="3-bet" value={formatPercent(rates.threeBet)} note="Re-raised when facing one raise" />
            <Stat label="Continuation bet" value={formatPercent(rates.cBet)} note="Bet the flop after raising last" />
            <Stat label="Went to showdown" value={formatPercent(rates.wentToShowdown)} note={`Won ${formatPercent(rates.wonAtShowdown)} of showdowns`} />
            <Stat label="Aggression factor" value={formatDecimal(rates.aggressionFactor, 2)} note="Postflop bets and raises per call" />
          </div>
          {filter.format !== 'tournament' && results.data?.map((s) => <Panel key={s.currency} title={`Cash results, ${s.currency}`}><ResultsChart series={s} /></Panel>)}
          <Panel title="By position" flush>
            <Lines first="Position" rows={[...POSITIONS, null].flatMap((p) => data.byPosition.filter((r) => r.position === p)).map((r) => ({ key: r.position ?? 'unknown', name: r.position ?? 'Not known', line: r }))} />
          </Panel>
          {data.byStakes.length > 0 && (
            <Panel title="By stakes" flush>
              <Lines first="Stakes" rows={data.byStakes.map((r) => ({ key: r.cashGameId, name: formatStakes(r.smallBlind, r.bigBlind, r.currency) + (r.currency ? '' : ' play chips'), line: r, net: <Net value={r.net} currency={r.currency} /> }))} />
            </Panel>
          )}
        </div>
      )}
    </>
  );
}

function Lines({ first, rows }: { first: string; rows: { key: string | number; name: string; line: StatLine; net?: ReactNode }[] }) {
  const hasNet = rows.some((r) => r.net);
  return (
    <Table>
      <thead>
        <tr><Th>{first}</Th><Th className={num}>Hands</Th>{hasNet && <Th className={num}>Result</Th>}<Th className={num}>bb/100</Th><Th className={num}>VPIP</Th><Th className={num}>PFR</Th><Th className={num}>3-bet</Th><Th className={num}>C-bet</Th><Th className={num}>Showdown</Th></tr>
      </thead>
      <tbody>
        {rows.map(({ key, name, line, net }) => (
          <tr key={key}>
            <Td className="font-medium">{name}</Td>
            <Td className={num}>{formatCount(line.hands)}</Td>
            {hasNet && <Td className={num}>{net}</Td>}
            <Td className={num}>{formatDecimal(line.bbPer100)}</Td>
            <Td className={num}>{formatPercent(line.rates.vpip)}</Td>
            <Td className={num}>{formatPercent(line.rates.pfr)}</Td>
            <Td className={num}>{formatPercent(line.rates.threeBet)}</Td>
            <Td className={num}>{formatPercent(line.rates.cBet)}</Td>
            <Td className={num}>{formatPercent(line.rates.wentToShowdown)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
