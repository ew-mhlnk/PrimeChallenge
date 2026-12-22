'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import type { PickMatch, PickState, PicksList, UserPicks } from './api';
import { useCached } from './useCached';

// Вкладка «Прогнозы»: список всех, кто сделал прогноз на турнир, и прогноз выбранного участника.

const SLOT = 100; // высота слота первого показанного круга, px

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

const STATE_COLOR: Record<PickState, string> = {
  hit: 'text-success', miss: 'text-destructive', out: 'text-destructive',
  pending: 'text-muted-foreground', none: 'text-muted-foreground', bye: 'text-muted-foreground',
};

function stateText(m: PickMatch): string {
  switch (m.state) {
    case 'hit': return `Верно${m.points ? ` · +${m.points}` : ''}`;
    case 'miss': return `Мимо · дальше ${m.winner}`;
    case 'out': return 'Вылет раньше этого круга';
    case 'bye': return 'Без матча';
    case 'none': return m.winner ? `Нет прогноза · дальше ${m.winner}` : 'Нет прогноза';
    default: return 'Ещё не сыгран';
  }
}

function PickBox({ m }: { m: PickMatch }) {
  const row = (p: string | null) => {
    const chosen = !!p && p === m.pick;
    return (
      <div className={cn('flex h-7 items-center gap-2 px-2.5 text-[13px]', chosen ? 'bg-muted font-semibold' : 'text-muted-foreground')}>
        <span className="min-w-0 flex-1 truncate" title={p || undefined}>{p || (m.state === 'bye' ? 'bye' : '—')}</span>
        {chosen && <span className="shrink-0 text-[11px] font-normal text-muted-foreground">выбор</span>}
      </div>
    );
  };
  return (
    <div className="w-full overflow-hidden rounded-md border bg-card shadow-sm">
      {row(m.player1)}
      <div className="h-px bg-border" />
      {row(m.player2)}
      <div className={cn('h-6 truncate border-t px-2.5 text-xs leading-6', STATE_COLOR[m.state])} title={stateText(m)}>{stateText(m)}</div>
    </div>
  );
}

function PicksBracket({ rounds }: { rounds: UserPicks['rounds'] }) {
  const [from, setFrom] = useState(0);
  const shown = rounds.slice(from);
  return (
    <div className="grid min-w-0 gap-4 [&>*]:min-w-0">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">Показать с круга:</span>
        <Tabs value={String(from)} onValueChange={(v) => setFrom(Number(v))}>
          <TabsList>{rounds.map((r, i) => <TabsTrigger key={r.label} value={String(i)}>{r.label}</TabsTrigger>)}</TabsList>
        </Tabs>
      </div>
      <Card className="p-4">
        <div className="overflow-x-auto pb-4">
          <div className="flex min-w-max">
            {shown.map((r, ci) => (
              <div key={r.label} className="w-64 shrink-0">
                <div className="mb-2 px-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{r.label}</div>
                {r.matches.map((m, i) => (
                  <div key={m.position} className="relative flex items-center px-3" style={{ height: SLOT * 2 ** ci }}>
                    {ci > 0 && <span className="absolute left-0 top-1/2 w-3 border-t" />}
                    {ci < shown.length - 1 && (
                      <>
                        <span className="absolute right-0 top-1/2 w-3 border-t" />
                        <span className={cn('absolute right-0 border-r', i % 2 === 0 ? 'bottom-0 top-1/2' : 'bottom-1/2 top-0')} />
                      </>
                    )}
                    <PickBox m={m} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}

function PicksStages({ stages }: { stages: UserPicks['stages'] }) {
  const label = { hit: 'Верно', miss: 'Мимо', pending: 'Ещё не решено' };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {stages.map((s) => (
        <Card key={s.stage}>
          <CardHeader className="pb-2"><CardTitle className="text-base">{s.title}</CardTitle></CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {s.picks.length === 0 && <span className="text-muted-foreground">Нет прогноза</span>}
            {s.picks.map((p) => (
              <div key={p.name} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                <span className="min-w-0 truncate font-medium">{p.name}</span>
                <span className={cn('shrink-0 text-xs', STATE_COLOR[p.state])}>{label[p.state]}{p.points ? ` · +${p.points}` : ''}</span>
              </div>
            ))}
            {s.winners.length > 0 && <p className="text-xs text-muted-foreground">Прошли: {s.winners.join(', ')}</p>}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function UserView({ tid, userId, onBack }: { tid: number; userId: string; onBack: () => void }) {
  const { data, refreshing } = useCached<UserPicks>(`/tournaments/${tid}/picks/${userId}`);
  return (
    <div className="grid min-w-0 gap-4 [&>*]:min-w-0">
      <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Все участники
      </button>
      {!data ? (
        <p className="text-sm text-muted-foreground">{refreshing ? 'Загрузка…' : 'Не получилось загрузить прогноз'}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="min-w-0 break-words text-lg font-semibold">{data.user.name}</h2>
            {data.user.username && data.user.name !== `@${data.user.username}` && <span className="text-sm text-muted-foreground">@{data.user.username}</span>}
            <span className="text-sm tabular-nums text-muted-foreground">
              {data.rank === null ? 'Очков пока нет' : `${data.rank} место · очки: ${data.score} · угадано: ${data.correct_picks}`}
            </span>
          </div>
          {data.rounds.length > 0 && <PicksBracket rounds={data.rounds} />}
          {data.stages.length > 0 && <PicksStages stages={data.stages} />}
          {data.rounds.length === 0 && data.stages.length === 0 && (
            <Card><CardContent className="p-6 text-sm text-muted-foreground">У турнира нет сетки, показать прогноз не на чем.</CardContent></Card>
          )}
        </>
      )}
    </div>
  );
}

function UsersList({ tid, onOpen }: { tid: number; onOpen: (id: number) => void }) {
  const { data, refreshing } = useCached<PicksList>(`/tournaments/${tid}/picks`);
  const [q, setQ] = useState('');
  const users = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^@/, '');
    return (data?.users || []).filter((u) => !s || `${u.name} ${u.username || ''} ${u.champion || ''}`.toLowerCase().includes(s));
  }, [data, q]);
  const champions = useMemo(() => {
    const n = new Map<string, number>();
    data?.users.forEach((u) => u.champion && n.set(u.champion, (n.get(u.champion) || 0) + 1));
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [data]);

  if (!data) return <p className="text-sm text-muted-foreground">{refreshing ? 'Загрузка…' : 'Не получилось загрузить прогнозы'}</p>;
  if (data.users.length === 0) {
    return <Card><CardContent className="p-6 text-sm text-muted-foreground">На этот турнир ещё никто не сделал прогноз.</CardContent></Card>;
  }
  return (
    <div className="grid min-w-0 gap-4 [&>*]:min-w-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Input className="w-full sm:w-72" placeholder="Имя, ник или чемпион" aria-label="Найти участника" value={q} onChange={(e) => setQ(e.target.value)} />
        {champions.length > 0 && (
          <span className="text-sm text-muted-foreground">Чаще всего в чемпионы: {champions.map(([name, n]) => `${name} (${n})`).join(', ')}</span>
        )}
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">#</TableHead>
                <TableHead>Участник</TableHead>
                <TableHead>Чемпион</TableHead>
                <TableHead className="text-right">Заполнено</TableHead>
                <TableHead className="text-right">Очки</TableHead>
                <TableHead className="text-right">Угадано</TableHead>
                <TableHead className="text-right">Изменён</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.user_id} className="cursor-pointer" onClick={() => onOpen(u.user_id)}>
                  <TableCell className="tabular-nums text-muted-foreground">{u.rank ?? '—'}</TableCell>
                  <TableCell>
                    <button type="button" className="block max-w-56 truncate text-left font-medium hover:underline" title={u.name}>{u.name}</button>
                    {u.username && u.name !== `@${u.username}` && <span className="block max-w-56 truncate text-xs text-muted-foreground">@{u.username}</span>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{u.champion || <span className="text-muted-foreground">не выбран</span>}</TableCell>
                  <TableCell className={cn('whitespace-nowrap text-right tabular-nums', u.picks < data.total && 'text-warning')}>
                    {data.total ? `${u.picks} из ${data.total}` : u.picks}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{u.score ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{u.correct_picks ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums text-muted-foreground">{when(u.updated_at)}</TableCell>
                  <TableCell><ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden /></TableCell>
                </TableRow>
              ))}
              {users.length === 0 && (
                <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground">Никого не нашлось</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export default function PicksTab({ tid, userId, onOpen, onBack }: {
  tid: number; userId: string | null; onOpen: (id: number) => void; onBack: () => void;
}) {
  return userId ? <UserView key={userId} tid={tid} userId={userId} onBack={onBack} /> : <UsersList tid={tid} onOpen={onOpen} />;
}
