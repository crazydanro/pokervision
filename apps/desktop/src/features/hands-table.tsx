import type { HandListItem } from '@pokervision/database';
import { formatAmount, formatStakes } from '@pokervision/shared';
import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Cards } from '@/components/cards';
import { Net } from '@/components/common';
import { num, Table, Td, Th } from '@/components/ui/table';
import { formatDateTime } from '@/services/format';

export function HandsTable({ rows, action }: { rows: HandListItem[]; action?: (hand: HandListItem, index: number) => ReactNode }) {
  const navigate = useNavigate();
  return (
    <Table>
      <thead>
        <tr>
          <Th>Played</Th>
          <Th>Table</Th>
          <Th>Stakes</Th>
          <Th>Position</Th>
          <Th>Cards</Th>
          <Th>Board</Th>
          <Th className={num}>Pot</Th>
          <Th className={num}>Result</Th>
          {action && <Th />}
        </tr>
      </thead>
      <tbody>
        {rows.map((h, i) => (
          <tr key={h.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/hands/${h.id}`)}>
            <Td>
              <Link to={`/hands/${h.id}`} className="tabular-nums hover:underline" onClick={(e) => e.stopPropagation()}>
                {formatDateTime(h.playedAt)}
              </Link>
            </Td>
            <Td className="max-w-48 truncate" title={h.tableName}>
              {h.tableName}
            </Td>
            <Td>{h.format === 'tournament' ? `Blinds ${formatStakes(h.smallBlind, h.bigBlind, null)}` : formatStakes(h.smallBlind, h.bigBlind, h.currency)}</Td>
            <Td>{h.heroPosition ?? '–'}</Td>
            <Td>
              <Cards cards={h.heroCards} />
            </Td>
            <Td>{h.board ? <Cards cards={h.board} /> : <span className="text-muted-foreground">No flop</span>}</Td>
            <Td className={num}>{formatAmount(h.totalPot, h.currency)}</Td>
            <Td className={num}>
              <span className="inline-flex items-center gap-1.5">
                {h.hasWarnings && <TriangleAlert className="size-3.5 text-warning" aria-label="This hand has import notes" />}
                <Net value={h.heroNet} currency={h.currency} />
              </span>
            </Td>
            {action && (
              <Td className="text-right" onClick={(e) => e.stopPropagation()}>
                {action(h, i)}
              </Td>
            )}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
