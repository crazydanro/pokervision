import type { TournamentRow } from '@pokervision/database';
import { formatAmount } from '@pokervision/shared';
import { Link, useNavigate } from 'react-router';
import { Net } from '@/components/common';
import { num, Table, Td, Th } from '@/components/ui/table';
import { formatBuyIn, formatCount, formatDateTime, ordinal, tournamentName } from '@/services/format';

export function TournamentsTable({ rows }: { rows: TournamentRow[] }) {
  const navigate = useNavigate();
  return (
    <Table>
      <thead>
        <tr>
          <Th>Tournament</Th>
          <Th>First hand</Th>
          <Th className={num}>Buy-in</Th>
          <Th className={num}>Entries</Th>
          <Th className={num}>Hands</Th>
          <Th>Finish</Th>
          <Th className={num}>Prize</Th>
          <Th className={num}>Bounties</Th>
          <Th className={num}>Result</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => (
          <tr key={t.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/tournaments/${t.id}`)}>
            <Td className="font-medium">
              <Link to={`/tournaments/${t.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{tournamentName(t)}</Link>
            </Td>
            <Td className="tabular-nums">{formatDateTime(t.firstHandAt)}</Td>
            <Td className={num}>{formatBuyIn(t)}</Td>
            <Td className={num}>{t.entries}</Td>
            <Td className={num}>{formatCount(t.handCount)}</Td>
            <Td>{finishText(t)}</Td>
            <Td className={num}>{t.prize === null ? <span className="text-muted-foreground">Unknown</span> : formatAmount(t.prize, t.currency)}</Td>
            <Td className={num}>{t.bounties > 0 ? formatAmount(t.bounties, t.currency) : '–'}</Td>
            <Td className={num}><Net value={t.net} currency={t.currency} /></Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export function finishText(t: TournamentRow): string {
  if (t.status === 'unknown') return 'Not known';
  if (t.place === null) return 'Finished';
  return t.entrants ? `${ordinal(t.place)} of ${formatCount(t.entrants)}` : ordinal(t.place);
}
