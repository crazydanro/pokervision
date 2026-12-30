import { formatAmount } from '@pokervision/shared';
import type { ResultSeries } from '@pokervision/database';
import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, formatDate, formatDateTime, plural } from '@/services/format';
import { Net } from './common';
import { Button } from './ui/button';
import { num, Table, Td, Th } from './ui/table';

/** Running result in one currency. One series, so the title names it and there is no legend. */
export function ResultsChart({ series }: { series: ResultSeries }) {
  const [asTable, setAsTable] = useState(false);
  const { currency, points } = series;
  const daily = [...Map.groupBy(points.slice(1), (p) => formatDate(p.playedAt))].map(([day, list]) => ({ day, ...list.at(-1)! })).reverse();
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-muted-foreground">
          <Net value={series.net} currency={currency} className="font-semibold" /> over {plural(series.hands, 'cash hand')}
        </p>
        <Button variant="ghost" size="sm" onClick={() => setAsTable(!asTable)}>
          {asTable ? 'Show chart' : 'Show table'}
        </Button>
      </div>
      {asTable ? (
        <div className="max-h-64 overflow-y-auto">
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th className={num}>Hands played</Th>
                <Th className={num}>Running result</Th>
              </tr>
            </thead>
            <tbody>
              {daily.map((d) => (
                <tr key={d.day}>
                  <Td>{d.day}</Td>
                  <Td className={num}>{formatCount(d.hand)}</Td>
                  <Td className={num}>
                    <Net value={d.net} currency={currency} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      ) : (
        <div className="h-64">
          <ResponsiveContainer>
            <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="hand" type="number" domain={[0, 'dataMax']} allowDecimals={false} tickFormatter={formatCount} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} />
              <YAxis width={72} tickFormatter={(v: number) => formatAmount(v, currency)} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} />
              <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
              <Tooltip
                cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
                isAnimationActive={false}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as ResultSeries['points'][number] | undefined;
                  if (!active || !p) return null;
                  return (
                    <div className="rounded-md border bg-popover px-3 py-2 text-[13px] shadow-lg">
                      <div className="font-semibold">
                        <Net value={p.net} currency={currency} />
                      </div>
                      <div className="text-muted-foreground">After hand {formatCount(p.hand)}</div>
                      <div className="text-muted-foreground">{formatDateTime(p.playedAt)}</div>
                    </div>
                  );
                }}
              />
              <Line dataKey="net" type="linear" stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" dot={false} activeDot={{ r: 4, stroke: 'var(--card)', strokeWidth: 2 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
