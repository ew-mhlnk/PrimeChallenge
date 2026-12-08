'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, SearchCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api } from './api';
import { readCache, writeCache } from './useCached';

type Issue = { issue: string; label: string; round: string | null; match: number | null; player1?: string | null; player2?: string | null; winner?: string | null };
type Gap = { id: number; name: string; dates: string | null; issues: Issue[] };

const CACHE = '/ui/legacy-gaps';

// Где в архивных сетках не хватает победителей, игроков или чемпиона.
export default function LegacyGaps() {
  const [busy, setBusy] = useState(false);
  // результат проверки живёт в кэше вкладки: после «назад» из турнира список на месте
  const [gaps, setGaps] = useState<Gap[] | null>(null);

  const run = async (quiet = false) => {
    if (!quiet) setBusy(true);
    try {
      const g = await api<Gap[]>('/tournaments/legacy/gaps');
      writeCache(CACHE, g);
      setGaps(g);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // вернулись после правки: тихо обновляем список
  useEffect(() => {
    const cached = readCache<Gap[]>(CACHE);
    if (cached) {
      setGaps(cached);
      run(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" disabled={busy} onClick={() => run()}><SearchCheck /> Найти пробелы в сетках</Button>
        <span className="text-sm text-muted-foreground">
          {gaps ? (gaps.length ? `Турниров с пробелами: ${gaps.length}` : '') : 'Матчи без победителя, пустые места, нет чемпиона'}
        </span>
      </div>
      {gaps && gaps.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-success"><Check className="h-4 w-4" /> Пробелов нет, все сетки полные</p>
      )}
      {gaps?.map((g) => (
        <Card key={g.id} className="overflow-hidden">
          <Link href={`/admin/tournaments/${g.id}`} className="flex items-center gap-2 border-b p-3 font-medium hover:bg-muted/50">
            <AlertTriangle className="h-4 w-4 text-warning" /> {g.name}
            <span className="text-sm font-normal text-muted-foreground">{[g.dates, `проблем: ${g.issues.length}`].filter(Boolean).join(' · ')}</span>
          </Link>
          <div className="divide-y text-sm">
            {g.issues.map((i, n) => (
              <div key={n} className="grid grid-cols-[4.5rem_1fr] gap-3 px-3 py-2 sm:grid-cols-[4.5rem_1fr_16rem]">
                <span className="tabular-nums text-muted-foreground">{i.round ? `${i.round}${i.match && i.round !== 'F' ? ` · ${i.match}` : ''}` : '—'}</span>
                <span className="truncate">{i.player1 || i.player2 ? `${i.player1 || '—'} — ${i.player2 || '—'}` : ''}</span>
                <span className="text-warning">{i.label}{i.issue === 'winner_mismatch' && i.winner ? `: ${i.winner}` : ''}</span>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}
