'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Pencil, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { api, FinalsStage, LegacyDraw } from './api';

// Итоговый турнир (WTA/ATP Finals): две группы с таблицей, полуфиналы парами и финал.
// Результаты можно вписать здесь: кто вышел из групп, пары и победители полуфиналов, чемпион.
// После сохранения лист таблицы этот турнир больше не перезаписывает, очки пересчитываются сразу.

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const NONE = '__none__';

type Form = { group_a: string[]; group_b: string[]; sf_players: string[]; sf_winners: (string | null)[]; champion: string | null };

function fromStages(stages: FinalsStage[]): Form {
  const by = (k: string) => stages.find((s) => s.stage === k);
  const sf = by('SF');
  const sfp = [...(sf?.players || []), '', '', '', ''].slice(0, 4);
  const win = (pair: string[]) => (sf?.winners || []).find((w) => pair.some((p) => same(p, w))) || null;
  return {
    group_a: by('GROUP_A')?.winners || [],
    group_b: by('GROUP_B')?.winners || [],
    sf_players: sfp,
    sf_winners: [win(sfp.slice(0, 2)), win(sfp.slice(2, 4))],
    champion: by('F')?.winners?.[0] || null,
  };
}

function Group({ s, advanced, editing, onToggle }: {
  s: FinalsStage; advanced: string[]; editing: boolean; onToggle: (p: string) => void;
}) {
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
              const isIn = advanced.some((w) => same(w, p));
              return (
                <tr key={`${p}-${i}`} className="border-t border-border/50">
                  <td className="whitespace-nowrap py-1.5 pr-3">
                    {editing && p ? (
                      <button type="button" onClick={() => onToggle(p)}
                        className={cn('rounded px-2 py-0.5 -ml-2 text-left hover:bg-muted', isIn && 'bg-muted font-medium text-success')}>
                        {isIn ? '✓ ' : ''}{p}
                      </button>
                    ) : (
                      <span className={isIn ? 'font-medium text-success' : ''}>{p || '—'}</span>
                    )}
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
        <p className="mt-2 text-xs text-muted-foreground">
          {editing ? 'Нажми на двух игроков, которые вышли в полуфинал' : advanced.length > 0 ? 'Зелёным — вышли в полуфинал' : ''}
        </p>
      </CardContent>
    </Card>
  );
}

function Line({ p, winner, editing, onPick }: { p?: string | null; winner?: string | null; editing: boolean; onPick?: () => void }) {
  const won = same(p, winner);
  const cls = cn('flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left', won && 'font-medium text-success');
  const body = (<><span>{p || 'ещё не известен'}</span>{won && <span className="text-xs">победа</span>}</>);
  return editing && p && onPick
    ? <button type="button" className={cn(cls, 'hover:bg-muted')} onClick={onPick}>{body}</button>
    : <div className={cls}>{body}</div>;
}

export default function FinalsView({ tid, stages, onSaved }: {
  tid?: number; stages: FinalsStage[]; onSaved?: (d: LegacyDraw) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Form>(() => fromStages(stages));
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!editing) setForm(fromStages(stages)); }, [stages, editing]);

  const by = (k: string) => stages.find((s) => s.stage === k);
  const groups = stages.filter((s) => s.stage.startsWith('GROUP'));
  const everyone = groups.flatMap((g) => g.players).filter(Boolean);
  const { sf_players: sfp, sf_winners: finalists, champion } = form;

  const toggleGroup = (key: 'group_a' | 'group_b', p: string) => setForm((f) => {
    const cur = f[key];
    if (cur.some((w) => same(w, p))) return { ...f, [key]: cur.filter((w) => !same(w, p)) };
    if (cur.length >= 2) { toast('Из группы выходят двое: сначала сними одного'); return f; }
    return { ...f, [key]: [...cur, p] };
  });
  const setSfPlayer = (i: number, p: string) => setForm((f) => {
    const players = [...f.sf_players];
    players[i] = p === NONE ? '' : p;
    const pair = Math.floor(i / 2);
    const winners = [...f.sf_winners];
    if (!players.slice(pair * 2, pair * 2 + 2).some((x) => same(x, winners[pair]))) winners[pair] = null;
    return { ...f, sf_players: players, sf_winners: winners, champion: winners.some((w) => same(w, f.champion)) ? f.champion : null };
  });
  const setSfWinner = (pair: number, p: string) => setForm((f) => {
    const winners = [...f.sf_winners];
    winners[pair] = same(winners[pair], p) ? null : p;
    return { ...f, sf_winners: winners, champion: winners.some((w) => same(w, f.champion)) ? f.champion : null };
  });
  const setChampion = (p: string) => setForm((f) => ({ ...f, champion: same(f.champion, p) ? null : p }));

  const save = async () => {
    if (!tid) return;
    setSaving(true);
    try {
      const d = await api<LegacyDraw>(`/tournaments/${tid}/finals`, { method: 'PUT', body: form });
      onSaved?.(d);
      setEditing(false);
      toast.success('Результаты сохранены, очки пересчитаны');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const playerSelect = (i: number) => (
    <Select value={sfp[i] || NONE} onValueChange={(v) => setSfPlayer(i, v)}>
      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>— не выбран —</SelectItem>
        {everyone.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  return (
    <div className="grid gap-4">
      {tid && (
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <Button size="sm" onClick={save} disabled={saving}>{saving ? 'Сохраняю…' : 'Сохранить результаты'}</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>Отмена</Button>
              <span className="text-xs text-muted-foreground">После сохранения таблица этот турнир больше не перезаписывает</span>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" /> Вписать результаты
            </Button>
          )}
        </div>
      )}
      {groups.length > 0 && (
        <div className="grid gap-4 2xl:grid-cols-2">
          {groups.map((g) => {
            const key = g.stage === 'GROUP_A' ? 'group_a' : 'group_b';
            return <Group key={g.stage} s={g} advanced={form[key]} editing={editing} onToggle={(p) => toggleGroup(key, p)} />;
          })}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Полуфиналы</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {editing ? (
              [0, 1].map((pair) => (
                <div key={pair} className="grid gap-2 rounded-md border p-2">
                  <div className="grid grid-cols-2 gap-2">{playerSelect(pair * 2)}{playerSelect(pair * 2 + 1)}</div>
                  <div className="divide-y divide-border/60 rounded-md border">
                    {[sfp[pair * 2], sfp[pair * 2 + 1]].map((p, j) => (
                      <Line key={j} p={p} winner={finalists[pair]} editing onPick={() => p && setSfWinner(pair, p)} />
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground">Нажми на победителя пары</span>
                </div>
              ))
            ) : by('SF') || sfp.some(Boolean) ? (
              [0, 1].map((pair) => (
                <div key={pair} className="divide-y divide-border/60 rounded-md border">
                  <Line p={sfp[pair * 2]} winner={finalists[pair]} editing={false} />
                  <Line p={sfp[pair * 2 + 1]} winner={finalists[pair]} editing={false} />
                </div>
              ))
            ) : <span className="text-muted-foreground">Пары ещё не заполнены</span>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Финал</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <div className="divide-y divide-border/60 rounded-md border">
              {finalists.map((p, i) => (
                <Line key={i} p={p} winner={champion} editing={editing} onPick={() => p && setChampion(p)} />
              ))}
            </div>
            {editing && <span className="text-xs text-muted-foreground">Нажми на чемпиона</span>}
            {champion && !editing && (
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
