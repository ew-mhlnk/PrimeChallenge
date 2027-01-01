'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { GitCompareArrows, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, Draw, DrawFeedState } from './api';

/** Чем наша сетка отличается от PDF. Сама она не меняется: здесь берут из PDF по одному отличию или все сразу. */
export default function DrawDifferences({ tid, draw, onDraw, onOpen }: {
  tid: number; draw: Draw; onDraw: (d: Draw) => void; onOpen: (matchId: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const list = draw.differences || [];
  const take = async (keys: string[]) => {
    setBusy(true);
    try {
      const d = await api<Draw>(`/tournaments/${tid}/draw-feed/apply`, { method: 'POST', body: { keys } });
      onDraw(d);
      toast.success('Сетка исправлена');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const check = async () => {
    setBusy(true);
    try {
      const s = await api<DrawFeedState>(`/tournaments/${tid}/draw-feed`, { method: 'POST' });
      const error = s.source === 'pdf' ? s.file?.error : s.error || s.file?.error;
      const d = await api<Draw>(`/tournaments/${tid}/draw`);
      onDraw(d);
      if (error) toast.error(error);
      else if (!s.source) toast('Сетка ещё не вышла');
      else if (d.differences?.length) toast(`Отличий от ${d.compared_with}: ${d.differences.length}`);
      else toast.success(`Сетка совпадает с ${d.compared_with || 'источником'}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const refresh = (
    <Button size="sm" variant="outline" disabled={busy} onClick={check} className="ml-auto"><RefreshCw className={busy ? 'animate-spin' : ''} /> Проверить PDF</Button>
  );
  if (!list.length) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        {draw.compared_with ? `Сетка совпадает с ${draw.compared_with}` : 'Сетку ещё не сверяли с PDF'}
        {refresh}
      </div>
    );
  }
  return (
    <section aria-label={`Отличия от ${draw.compared_with}`} className="rounded-lg border border-warning/40 bg-warning/10 text-sm">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <GitCompareArrows className="h-4 w-4 text-warning" />
        <span className="text-warning">Отличается от {draw.compared_with}: <span className="tabular-nums">{list.length}</span></span>
        <span className="text-muted-foreground">Сама сетка не меняется</span>
        {refresh}
        <Button size="sm" variant="outline" disabled={busy} onClick={() => take(list.map((x) => x.key))}>Взять всё из {draw.compared_with}</Button>
      </div>
      <ul className="max-h-96 overflow-y-auto border-t border-warning/20">
        {list.map((x) => (
          <li key={x.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-warning/10 px-4 py-2 last:border-0">
            <button onClick={() => onOpen(x.match_id)} className="w-28 shrink-0 text-left text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{x.label}</button>
            <span className="min-w-0 flex-1 basis-60 break-words">
              <span className="text-muted-foreground">у нас</span> {x.ours} <span className="text-muted-foreground">→ в {draw.compared_with}</span> <span className="font-medium">{x.theirs}</span>
            </span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => take([x.key])} aria-label={`${x.label}: взять ${x.theirs}`}>Взять</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
