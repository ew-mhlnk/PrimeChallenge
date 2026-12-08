'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api } from './api';
import { dropCache, readCache, writeCache } from './useCached';

type Result = { id: number; name: string; sheet_name: string | null; ok: boolean; matches?: number; finals_stages?: number; reason?: string };

// Разовая сверка архива с таблицей: перечитать сетки всех архивных турниров, включая скрытые листы.
export default function LegacyDrawSync() {
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  useEffect(() => setResults(readCache<Result[]>('/ui/legacy-sync') ?? null), []);

  const run = async () => {
    setBusy(true);
    try {
      const r = await api<Result[]>('/tournaments/legacy/sync-draws', { method: 'POST' });
      setResults(r);
      writeCache('/ui/legacy-sync', r);
      // кэш сеток на страницах турниров больше не актуален
      r.forEach((x) => dropCache(`/tournaments/${x.id}/legacy-draw`));
      const bad = r.filter((x) => !x.ok).length;
      if (bad) toast(`Сетки обновлены, с проблемами: ${bad}`);
      else toast.success(`Сетки обновлены у всех ${r.length} турниров`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const bad = (results || []).filter((r) => !r.ok);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" disabled={busy} onClick={run}>
          <RefreshCw className={busy ? 'animate-spin' : ''} /> Подтянуть недостающие сетки из таблицы
        </Button>
        <span className="text-sm text-muted-foreground">
          {results ? `Готово: ${results.length - bad.length} из ${results.length}` : 'Только для турниров, у которых сетки в базе ещё нет. Готовые сетки не трогаются'}
        </span>
      </div>
      {bad.length > 0 && (
        <Card className="divide-y">
          {bad.map((r) => (
            <Link key={r.id} href={`/admin/tournaments/${r.id}`} className="flex items-start gap-3 p-3 text-sm hover:bg-muted/50">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span><b>{r.name}</b> <span className="text-muted-foreground">· {r.reason}</span></span>
            </Link>
          ))}
        </Card>
      )}
      {results && bad.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-success"><Check className="h-4 w-4" /> У всех турниров сетка на месте</p>
      )}
    </div>
  );
}
