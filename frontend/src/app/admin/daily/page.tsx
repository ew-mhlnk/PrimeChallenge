'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, RefreshCw, Search, Users } from 'lucide-react';
import { api, DAILY_STATUS, DailyMatch, DailySummary } from '@/components/admin/api';
import DailyAddDialog from '@/components/admin/DailyAddDialog';
import DailyMatchSheet from '@/components/admin/DailyMatchSheet';
import PageHeader from '@/components/admin/PageHeader';
import TournamentSearch from '@/components/admin/TournamentSearch';
import { useCached } from '@/components/admin/useCached';
import toast from 'react-hot-toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDay(new Date());
const shift = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoDay(d);
};
const dayTitle = (day: string) => {
  const s = new Date(`${day}T12:00:00`).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

type Filter = 'all' | 'open' | 'done';

function needsResult(m: DailyMatch): boolean {
  if (m.status === 'COMPLETED' || m.status === 'CANCELLED') return false;
  return !!m.start_time && new Date(m.start_time) < new Date(Date.now() - 3 * 3600 * 1000);
}

function StatusPill({ m }: { m: DailyMatch }) {
  if (needsResult(m)) return <Badge variant="outline" className="border-warning/60 text-warning">Ждёт результат</Badge>;
  const cls: Record<string, string> = {
    LIVE: 'border-destructive/60 text-destructive',
    COMPLETED: 'border-success/50 text-success',
    CANCELLED: 'text-muted-foreground',
  };
  return <Badge variant="outline" className={cls[m.status] || 'text-muted-foreground'}>{DAILY_STATUS[m.status] || m.status}</Badge>;
}

function MatchRow({ m, showTournament, onClick }: { m: DailyMatch; showTournament: boolean; onClick: () => void }) {
  const side = (n: 1 | 2) => {
    const name = n === 1 ? m.player1 : m.player2;
    const won = m.winner === n;
    const lost = !!m.winner && m.winner !== n;
    return <span className={cn('truncate', won && 'font-semibold', lost && 'text-muted-foreground')}>{name || '—'}</span>;
  };
  return (
    <button onClick={onClick} className="grid w-full grid-cols-[3rem_1fr_auto] items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-accent/60 sm:grid-cols-[3rem_minmax(0,14rem)_1fr_8rem_8.5rem_3.5rem]">
      <span className="tabular-nums text-muted-foreground">{m.start_time && m.start_time.slice(11, 16) !== '00:00' ? m.start_time.slice(11, 16) : '—'}</span>
      <span className="hidden truncate text-muted-foreground sm:block">
        {showTournament ? m.tournament : ''}{m.round ? `${showTournament ? ' · ' : ''}${m.round}` : ''}
      </span>
      <span className="min-w-0">
        <span className="flex min-w-0 items-center gap-2">
          {side(1)}<span className="text-muted-foreground">—</span>{side(2)}
        </span>
        <span className="mt-1 flex items-center gap-2 text-xs sm:hidden">
          <StatusPill m={m} />
          {m.score && <span className="tabular-nums text-muted-foreground">{m.score}</span>}
        </span>
      </span>
      <span className="hidden tabular-nums text-muted-foreground sm:block">{m.score || ''}</span>
      <span className="hidden sm:block"><StatusPill m={m} /></span>
      <span className="flex items-center justify-end gap-1 text-xs text-muted-foreground" title="Прогнозов">
        <Users className="h-3.5 w-3.5" />{m.picks}
      </span>
    </button>
  );
}

export default function DailyPage() {
  const [mode, setMode] = useState<'day' | 'tournament'>('day');
  const [day, setDay] = useState(today);
  const [year, setYear] = useState<string>('');
  const [tournament, setTournament] = useState<string>('');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<DailyMatch | null>(null);
  const [adding, setAdding] = useState(false);

  // Режим, день и турнир хранятся в адресе, чтобы после перезагрузки или «назад» открывалось то же место.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('mode') === 'tournament') setMode('tournament');
    if (p.get('day')) setDay(p.get('day')!);
    if (p.get('year')) setYear(p.get('year')!);
    if (p.get('t')) setTournament(p.get('t')!);
  }, []);
  useEffect(() => {
    const p = new URLSearchParams();
    if (mode === 'tournament') {
      p.set('mode', 'tournament');
      if (year) p.set('year', year);
      if (tournament) p.set('t', tournament);
    } else if (day !== today()) p.set('day', day);
    const qs = p.toString();
    window.history.replaceState(null, '', qs ? `/admin/daily?${qs}` : '/admin/daily');
  }, [mode, day, year, tournament]);

  const summary = useCached<DailySummary>('/daily/summary');
  const years = summary.data?.years || [];
  const activeYear = year || (years[0] ? String(years[0]) : '');
  const tournamentsOfYear = (summary.data?.tournaments || []).filter((t) => !activeYear || String(t.year) === activeYear);
  const activeTournament = tournament || tournamentsOfYear[0]?.name || '';

  const path =
    mode === 'day'
      ? `/daily/matches?day=${day}`
      : activeTournament
        ? `/daily/matches?tournament=${encodeURIComponent(activeTournament)}${activeYear ? `&year=${activeYear}` : ''}`
        : null;
  const matches = useCached<DailyMatch[]>(path);

  const visible = useMemo(() => {
    let list = matches.data || [];
    if (filter === 'open') list = list.filter((m) => m.status !== 'COMPLETED' && m.status !== 'CANCELLED');
    if (filter === 'done') list = list.filter((m) => m.status === 'COMPLETED');
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      list = list.filter((m) => `${m.player1} ${m.player2}`.toLowerCase().includes(s));
    }
    return list;
  }, [matches.data, filter, q]);

  // Группы: в режиме дня — по турнирам, в режиме турнира — по дням.
  const groups = useMemo(() => {
    const g = new Map<string, DailyMatch[]>();
    for (const m of visible) {
      const k = mode === 'day' ? m.tournament || 'Без турнира' : m.start_time?.slice(0, 10) || 'Без даты';
      g.set(k, [...(g.get(k) || []), m]);
    }
    return Array.from(g.entries());
  }, [visible, mode]);

  const days = summary.data?.days || [];
  const prevDay = [...days].reverse().find((d) => d.day < day)?.day;
  const nextDay = days.find((d) => d.day > day)?.day;
  const waiting = (matches.data || []).filter(needsResult).length;

  const [fetching, setFetching] = useState(false);
  const fetchApi = async () => {
    setFetching(true);
    try {
      const body = mode === 'day' ? { day } : {};
      const r = await api<{ api_total: number; matches: number; created: number; updated: number; new_players: string[]; unwanted_with_picks?: { match: string; picks: number }[] }>(
        '/daily/fetch', { method: 'POST', body });
      if (!r.api_total) toast(mode === 'day' ? 'API не вернул матчей на этот день' : 'API не вернул матчей');
      else {
        const parts = [`новых ${r.created}`, `обновлено ${r.updated}`];
        if (r.new_players.length) parts.push(`новых игроков ${r.new_players.length}, им нужен перевод`);
        toast.success(`Из API: ${r.matches} матчей (${parts.join(', ')})`);
      }
      // Квалификация и другие лишние матчи скрываются сами, но не те, на которые уже поставили
      const kept = r.unwanted_with_picks ?? [];
      if (kept.length) {
        toast(`Лишние матчи с прогнозами оставлены: ${kept.map((k) => `${k.match} (${k.picks})`).join(', ')}. Убрать можно вручную`, { duration: 15000 });
      }
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setFetching(false);
    }
  };

  const refresh = () => {
    matches.reload();
    summary.reload();
  };

  return (
    <>
      <PageHeader title="Daily Challenge" description="Матчи дня, результаты и прогнозы. Очки пересчитываются сразу после сохранения.">
        <Button variant="outline" disabled={fetching} onClick={fetchApi}>
          <RefreshCw className={fetching ? 'animate-spin' : ''} /> {mode === 'day' ? 'Подтянуть день из API' : 'Подтянуть из API'}
        </Button>
        <Button onClick={() => setAdding(true)}><Plus /> Добавить матчи</Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={mode} onValueChange={(v) => setMode(v as 'day' | 'tournament')}>
          <TabsList>
            <TabsTrigger value="day">По дням</TabsTrigger>
            <TabsTrigger value="tournament">По турнирам</TabsTrigger>
          </TabsList>
        </Tabs>

        {mode === 'day' ? (
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" disabled={!prevDay} onClick={() => prevDay && setDay(prevDay)} title="Предыдущий день с матчами">
              <ChevronLeft />
            </Button>
            <Input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-40" />
            <Button variant="outline" size="icon" disabled={!nextDay} onClick={() => nextDay && setDay(nextDay)} title="Следующий день с матчами">
              <ChevronRight />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDay(today())}>Сегодня</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={activeYear} onValueChange={(v) => { setYear(v); setTournament(''); }}>
              <SelectTrigger className="w-28"><SelectValue placeholder="Год" /></SelectTrigger>
              <SelectContent>
                {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
            <TournamentSearch
              items={summary.data?.tournaments || []}
              value={activeTournament}
              year={activeYear}
              onChange={(name, y) => { if (y) setYear(String(y)); setTournament(name); }}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Все матчи</SelectItem>
              <SelectItem value="open">Без результата</SelectItem>
              <SelectItem value="done">Завершённые</SelectItem>
            </SelectContent>
          </Select>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Игрок" className="w-40 pl-8" />
          </div>
        </div>
      </div>

      {mode === 'day' && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <CalendarDays className="h-4 w-4 text-muted-foreground" />
          <span>{dayTitle(day)}</span>
          {matches.data && <span className="text-muted-foreground">· матчей: {matches.data.length}</span>}
          {waiting > 0 && <span className="text-warning">· ждут результат: {waiting}</span>}
        </div>
      )}

      {matches.data === undefined && path ? (
        <Card className="grid gap-3 p-6">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-6 animate-pulse rounded bg-muted" />)}
        </Card>
      ) : groups.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-12 text-center">
          <p className="text-muted-foreground">{mode === 'day' ? 'В этот день матчей нет' : 'Матчей не найдено'}</p>
          <Button variant="outline" onClick={() => setAdding(true)}><Plus /> Добавить матчи</Button>
        </Card>
      ) : (
        <div className="grid gap-5">
          {groups.map(([title, list]) => (
            <section key={title}>
              <h2 className="mb-2 flex items-baseline gap-2 font-semibold">
                {mode === 'day' ? title : title === 'Без даты' ? title : dayTitle(title)}
                <span className="text-sm font-normal text-muted-foreground">{list.length}</span>
              </h2>
              <Card className="divide-y overflow-hidden">
                {list.map((m) => <MatchRow key={m.id} m={m} showTournament={mode !== 'day'} onClick={() => setSelected(m)} />)}
              </Card>
            </section>
          ))}
        </div>
      )}

      <DailyMatchSheet
        match={selected}
        onClose={() => setSelected(null)}
        onSaved={(m) => {
          matches.setData((matches.data || []).map((x) => (x.id === m.id ? m : x)));
          refresh();
        }}
        onDeleted={(id) => {
          matches.setData((matches.data || []).filter((x) => x.id !== id));
          refresh();
        }}
      />
      <DailyAddDialog
        open={adding}
        onOpenChange={setAdding}
        day={mode === 'day' ? day : today()}
        tournaments={Array.from(new Set((summary.data?.tournaments || []).map((t) => t.name)))}
        onCreated={refresh}
      />
    </>
  );
}
