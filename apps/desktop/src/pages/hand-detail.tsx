import { formatAmount, formatStakes } from '@pokervision/shared';
import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Cards } from '@/components/cards';
import { Badge, Empty, LoadError, Net, PageHeader, Panel } from '@/components/common';
import { Button } from '@/components/ui/button';
import { num, Table, Td, Th } from '@/components/ui/table';
import { Replayer } from '@/features/replayer';
import { useData } from '@/hooks/use-app';
import { api } from '@/services/api';
import { formatDateTime } from '@/services/format';

export function HandPage() {
  const id = Number(useParams().id);
  const { data, error } = useData(['hand', id], () => api.getHand(id));
  const back = { to: '/hands', label: 'Hands' };
  if (error) return <LoadError error={error} />;
  if (data === undefined) return null;
  if (data === null) return <><PageHeader title="Hand" back={back} /><Panel><Empty title="This hand does not exist" /></Panel></>;

  const { hand } = data;
  const { currency, tournament } = hand;
  const money = (n: number) => formatAmount(n, currency);
  const step = (to: number | null, label: string, icon: React.ReactNode) =>
    to === null ? (
      <Button variant="outline" size="icon" aria-label={label} disabled>{icon}</Button>
    ) : (
      <Button variant="outline" size="icon" aria-label={label} asChild><Link to={`/hands/${to}`} replace>{icon}</Link></Button>
    );

  return (
    <>
      <PageHeader title={`Hand ${hand.handId}`} back={data.sessionId ? { to: `/sessions/${data.sessionId}`, label: 'Session' } : back}>
        {step(data.previousId, 'Previous hand in the session', <ChevronLeft />)}
        {step(data.nextId, 'Next hand in the session', <ChevronRight />)}
      </PageHeader>
      <p className="-mt-4 mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
        <span>{formatDateTime(hand.playedAt)}</span>
        <span>{hand.tableName}</span>
        <span>
          {tournament && data.tournamentId ? (
            <><Link className="text-primary hover:underline" to={`/tournaments/${data.tournamentId}`}>Tournament {tournament.id}</Link>, {tournament.level}, blinds {formatStakes(hand.smallBlind, hand.bigBlind, null)}{hand.ante > 0 && `, ante ${money(hand.ante)}`}</>
          ) : formatStakes(hand.smallBlind, hand.bigBlind, currency)}
        </span>
        <span>Your result <Net value={hand.players.find((p) => p.isHero)!.net} currency={currency} className="font-semibold" /></span>
        {hand.isZoom && <Badge>Zoom</Badge>}
        {hand.isPlayMoney && <Badge>Play money</Badge>}
      </p>
      <div className="space-y-4">
        {hand.warnings.length > 0 && (
          <div className="flex gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
            <ul className="space-y-1">
              {hand.warnings.map((w, i) => <li key={i}>{w.code === 'UNRECOGNIZED_LINE' ? `Line not recognised: "${w.message}"` : w.message}</li>)}
            </ul>
          </div>
        )}
        <Replayer key={id} hand={hand} steps={data.replay} />
        <Panel title="Players" flush>
          <Table>
            <thead><tr><Th>Seat</Th><Th>Player</Th><Th>Position</Th><Th>Cards</Th><Th className={num}>Starting stack</Th><Th className={num}>Put in</Th><Th className={num}>Collected</Th><Th className={num}>Net</Th><Th className={num}>Ending stack</Th></tr></thead>
            <tbody>
              {hand.players.map((p) => (
                <tr key={p.seat}>
                  <Td>{p.seat}</Td>
                  <Td className={p.isHero ? 'font-semibold' : undefined}>{p.name}{p.isHero && ' (you)'}</Td>
                  <Td>{p.dealtIn ? (p.position ?? '–') : 'Sitting out'}</Td>
                  <Td>{p.cards ? <span className="inline-flex items-center gap-2"><Cards cards={p.cards} />{p.cardSource === 'mucked' && <span className="text-xs text-muted-foreground">Mucked</span>}</span> : <span className="text-muted-foreground">{p.dealtIn ? 'Not revealed' : '–'}</span>}</Td>
                  <Td className={num}>{money(p.startingStack)}</Td>
                  <Td className={num}>{money(p.invested)}</Td>
                  <Td className={num}>{money(p.collected)}</Td>
                  <Td className={num}><Net value={p.net} currency={currency} /></Td>
                  <Td className={num}>{p.endingStack === null ? 'Unknown' : money(p.endingStack)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="px-3 py-2.5 text-[13px] text-muted-foreground">
            {hand.pots.map((p) => `${{ total: 'Total pot', main: 'Main pot', side: 'Side pot' }[p.kind]}${p.kind === 'side' && hand.pots.length > 3 ? ` ${p.index}` : ''} ${money(p.amount)}`).join(', ')}, rake {money(hand.rake)}
          </p>
        </Panel>
        <details className="rounded-lg border bg-card">
          <summary className="cursor-pointer px-4 py-3 font-semibold">Original hand history</summary>
          <pre className="overflow-x-auto px-4 pb-4 font-mono text-xs leading-relaxed text-muted-foreground select-text">{hand.raw}</pre>
        </details>
      </div>
    </>
  );
}
