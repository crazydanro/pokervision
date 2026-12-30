import type { HandListItem } from '@pokervision/database';
import { formatStakes } from '@pokervision/shared';
import { DropdownMenu } from 'radix-ui';
import { MoreHorizontal, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Empty, LoadError, Net, PageHeader, Pager, Panel, Stat } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, Input } from '@/components/ui/controls';
import { num, Table, Td, Th } from '@/components/ui/table';
import { HandsTable } from '@/features/hands-table';
import { MoneyList } from '@/features/sessions-table';
import { TournamentsTable } from '@/features/tournaments-table';
import { useAction, useData } from '@/hooks/use-app';
import { api } from '@/services/api';
import { formatCount, formatDate, formatDateTime, formatDuration, formatTime, sessionName } from '@/services/format';

const PAGE = 50;

export function SessionPage() {
  const id = Number(useParams().id);
  return <SessionView key={id} id={id} />;
}

function SessionView({ id }: { id: number }) {
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState<string | null>(null);
  const { data: s, error, isPlaceholderData } = useData(['session', id], () => api.getSession(id));
  const hands = useData(['hands', 'session', id, page], () => api.listHands({ sessionId: id, direction: 'asc', page, pageSize: PAGE }));
  const rename = useAction(async (name: string) => {
    await api.renameSession(id, name || null);
    setDraft(null);
  }, 'Session renamed');
  const split = useAction((handId: number) => api.splitSession(handId), 'Session split');
  const move = useAction((handId: number, edge: 'start' | 'end') => api.moveSessionBoundary(handId, edge), 'Session boundary moved');
  const back = { to: '/sessions', label: 'Sessions' };

  if (error) return <LoadError error={error} />;
  if (s === undefined || isPlaceholderData) return null;
  if (s === null) return <><PageHeader title="Session" back={back} /><Panel><Empty title="This session no longer exists">It was merged into another one, or its hands were regrouped.</Empty></Panel></>;

  const menu = (hand: HandListItem, index: number) => {
    const position = page * PAGE + index;
    const first = position === 0;
    const last = position === s.handCount - 1;
    const items = [
      { label: 'Split: start a new session here', off: first, run: () => split.run(hand.id) },
      { label: 'Move earlier hands to the previous session', off: first || s.previousId === null, run: () => move.run(hand.id, 'start') },
      { label: 'Move later hands to the next session', off: last || s.nextId === null, run: () => move.run(hand.id, 'end') },
    ];
    return (
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button variant="ghost" size="icon" className="size-7" aria-label="Session boundary"><MoreHorizontal /></Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" className="z-50 rounded-md border bg-popover p-1 shadow-lg">
            {items.map((item) => (
              <DropdownMenu.Item key={item.label} disabled={item.off} onSelect={item.run} className="cursor-pointer rounded px-2 py-1.5 text-sm outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-muted">
                {item.label}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    );
  };

  return (
    <>
      <PageHeader title={sessionName(s)} back={back}>
        <Button variant="outline" onClick={() => setDraft(s.name ?? '')}><Pencil />Rename</Button>
      </PageHeader>
      <div className="space-y-4">
        <div className="grid grid-cols-5 gap-4">
          <Stat label="Duration" value={formatDuration(s.endedAt - s.startedAt)} note={`${formatDateTime(s.startedAt)} to ${formatDate(s.startedAt) === formatDate(s.endedAt) ? formatTime(s.endedAt) : formatDateTime(s.endedAt)}`} />
          <Stat label="Hands" value={formatCount(s.handCount)} note={`${formatCount(s.cashHands)} cash, ${formatCount(s.tournamentHands)} tournament`} />
          <Stat label="Tables" value={s.tableCount} />
          <Stat label="Cash result" value={<MoneyList results={s.cashResults} />} note={unknownNote(s.cashResults, 'hand')} />
          <Stat label="Tournament result" value={<MoneyList results={s.tournamentResults} />} note={unknownNote(s.tournamentResults, 'tournament')} />
        </div>
        {s.tables.length > 0 && (
          <Panel title="Cash tables" flush>
            <Table>
              <thead><tr><Th>Table</Th><Th>Stakes</Th><Th>From</Th><Th>To</Th><Th className={num}>Hands</Th><Th className={num}>Result</Th></tr></thead>
              <tbody>
                {s.tables.map((t) => (
                  <tr key={t.id}>
                    <Td>{t.tableName}</Td>
                    <Td>{formatStakes(t.smallBlind, t.bigBlind, t.currency)}</Td>
                    <Td>{formatTime(t.startedAt)}</Td>
                    <Td>{formatTime(t.endedAt)}</Td>
                    <Td className={num}>{formatCount(t.handCount)}</Td>
                    <Td className={num}><Net value={t.unknownResults === t.handCount ? null : t.net} currency={t.currency} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Panel>
        )}
        {s.tournaments.length > 0 && <Panel title="Tournaments" flush><TournamentsTable rows={s.tournaments} /></Panel>}
        {hands.data && (
          <Panel title="Hands" flush>
            <HandsTable rows={hands.data.rows} action={menu} />
            <Pager page={page} pageSize={PAGE} total={hands.data.total} onPage={setPage} />
          </Panel>
        )}
      </div>
      <Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)} title="Rename session">
        <form onSubmit={(e) => { e.preventDefault(); rename.run(draft ?? ''); }}>
          <Input autoFocus aria-label="Session name" className="w-full" maxLength={100} value={draft ?? ''} placeholder={sessionName({ ...s, name: null })} onChange={(e) => setDraft(e.target.value)} />
          <p className="mt-2 text-[13px] text-muted-foreground">Leave empty to use the date.</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
            <Button disabled={rename.pending}>Save name</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function unknownNote(results: { unknown: number }[], what: string) {
  const unknown = results.reduce((n, r) => n + r.unknown, 0);
  return unknown > 0 ? `${unknown} ${what}${unknown === 1 ? '' : 's'} without a known result` : undefined;
}
