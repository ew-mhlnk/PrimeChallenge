'use client';

import { Trophy } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { FinalsStage } from './api';

// Итоговый турнир (WTA/ATP Finals): две группы с таблицей, полуфиналы парами и финал.
// Данные этапов читаются из листа таблицы; здесь только показ.

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

function Group({ s }: { s: FinalsStage }) {
  const rows = s.table_rows || [];
  const cols = s.columns || [];
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{s.title || (s.stage === 'GROUP_A' ? 'Группа A' : 'Группа B')}</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm">
          {cols.some(Boolean) && (
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="py-1 text-left font-normal">Игрок</th>
                {cols.map((c, i) => <th key={i} className="whitespace-nowrap px-2 py-1 text-center font-normal">{c}</th>)}
                <th className="py-1 text-right font-normal">В/П</th>
              </tr>
            </thead>
          )}
          <tbody>
            {s.players.map((p, i) => {
              const advanced = s.winners.some((w) => same(w, p));
              return (
                <tr key={`${p}-${i}`} className="border-t border-border/50">
                  <td className={cn('whitespace-nowrap py-1.5 pr-3', advanced ? 'font-medium text-success' : '')}>
                    {p || '—'}
                  </td>
                  {(rows[i]?.cells || []).map((c, j) => (
                    <td key={j} className="whitespace-nowrap px-2 py-1.5 text-center tabular-nums text-muted-foreground">{c}</td>
                  ))}
                  <td className="whitespace-nowrap py-1.5 pl-2 text-right tabular-nums">{rows[i]?.wl || ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {s.winners.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Зелёным — вышли в полуфинал</p>}
      </CardContent>
    </Card>
  );
}

function Match({ a, b, winner }: { a?: string; b?: string; winner?: string }) {
  const line = (p?: string) => (
    <div className={cn('flex items-center justify-between gap-2 px-3 py-1.5', same(p, winner) ? 'font-medium text-success' : '')}>
      <span>{p || 'ещё не известен'}</span>
      {same(p, winner) && <span className="text-xs">победа</span>}
    </div>
  );
  return (
    <div className="divide-y divide-border/60 rounded-md border">
      {line(a)}
      {line(b)}
    </div>
  );
}

export default function FinalsView({ stages }: { stages: FinalsStage[] }) {
  const by = (k: string) => stages.find((s) => s.stage === k);
  const groups = stages.filter((s) => s.stage.startsWith('GROUP'));
  const sf = by('SF');
  const f = by('F');
  const sfp = sf?.players || [];
  // Победитель каждого полуфинала — тот из пары, кто есть в winners
  const sfWinner = (pair: (string | undefined)[]) => (sf?.winners || []).find((w) => pair.some((p) => same(p, w)));
  const finalists = [sfWinner([sfp[0], sfp[1]]), sfWinner([sfp[2], sfp[3]])];
  const champion = f?.winners?.[0];

  return (
    <div className="grid gap-4">
      {groups.length > 0 && <div className="grid gap-4 2xl:grid-cols-2">{groups.map((g) => <Group key={g.stage} s={g} />)}</div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Полуфиналы</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {sf ? (
              <>
                <Match a={sfp[0]} b={sfp[1]} winner={finalists[0]} />
                <Match a={sfp[2]} b={sfp[3]} winner={finalists[1]} />
              </>
            ) : <span className="text-muted-foreground">Этап ещё не заполнен в таблице</span>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Финал</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <Match a={finalists[0]} b={finalists[1]} winner={champion} />
            {champion && (
              <div className="flex items-center gap-2 font-medium">
                <Trophy className="h-4 w-4 text-warning" /> Чемпион: {champion}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
