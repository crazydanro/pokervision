import type { MoneyResult, SessionSummary } from '@pokervision/database';
import { formatStakes } from '@pokervision/shared';
import { Link, useNavigate } from 'react-router';
import { Badge, Net } from '@/components/common';
import { Checkbox } from '@/components/ui/controls';
import { num, Table, Td, Th } from '@/components/ui/table';
import { formatCount, formatDateTime, formatDuration, plural, sessionName } from '@/services/format';

/** Results per currency. Currencies are never added together. */
export function MoneyList({ results, playMoneyLabel = true }: { results: MoneyResult[]; playMoneyLabel?: boolean }) {
  if (results.length === 0) return <span className="text-muted-foreground">–</span>;
  return (
    <span className="inline-flex flex-col items-end">
      {results.map((r) => (
        <span key={r.currency}>
          <Net value={r.unknown === r.hands ? null : r.net} currency={r.currency} />
          {!r.currency && playMoneyLabel && r.unknown < r.hands && <span className="text-muted-foreground"> play chips</span>}
        </span>
      ))}
    </span>
  );
}

export const stakesText = (s: SessionSummary) => s.stakes.map((g) => formatStakes(g.smallBlind, g.bigBlind, g.currency)).join(', ');

export function SessionsTable({ rows, selected, onSelect }: { rows: SessionSummary[]; selected?: Set<number>; onSelect?: (id: number, on: boolean) => void }) {
  const navigate = useNavigate();
  return (
    <Table>
      <thead>
        <tr>
          {onSelect && <Th className="w-8" />}
          <Th>Session</Th>
          <Th>Started</Th>
          <Th>Duration</Th>
          <Th className={num}>Hands</Th>
          <Th className={num}>Tables</Th>
          <Th>Played</Th>
          <Th className={num}>Cash</Th>
          <Th className={num}>Tournaments</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/sessions/${s.id}`)}>
            {onSelect && (
              <Td onClick={(e) => e.stopPropagation()}>
                <Checkbox aria-label={`Select ${sessionName(s)}`} checked={selected?.has(s.id)} onCheckedChange={(on) => onSelect(s.id, on === true)} />
              </Td>
            )}
            <Td className="max-w-56 truncate font-medium">
              <Link to={`/sessions/${s.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>
                {sessionName(s)}
              </Link>{' '}
              {s.isOpen && <Badge tone="positive">Open</Badge>}
            </Td>
            <Td className="tabular-nums">{formatDateTime(s.startedAt)}</Td>
            <Td>{formatDuration(s.endedAt - s.startedAt)}</Td>
            <Td className={num}>{formatCount(s.handCount)}</Td>
            <Td className={num}>{s.tableCount}</Td>
            <Td className="max-w-52 truncate" title={stakesText(s)}>
              {[stakesText(s), s.tournamentIds.length > 0 && plural(s.tournamentIds.length, 'tournament')].filter(Boolean).join(', ')}
            </Td>
            <Td className={num}><MoneyList results={s.cashResults} /></Td>
            <Td className={num}><MoneyList results={s.tournamentResults} playMoneyLabel={false} /></Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
