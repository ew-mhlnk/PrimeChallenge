'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import PageHeader from '@/components/admin/PageHeader';
import WeeklyChart, { Week } from '@/components/admin/WeeklyChart';
import { useCached } from '@/components/admin/useCached';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Stats = {
  totals: { users: number; new_7d: number; ever_played: number; active_7d: number; active_30d: number; daily_picks_7d: number };
  weekly: Week[];
  tournaments: { id: number; name: string; mode: string; year: number | null; type: string | null;
                 participants: number; avg_score: number | null; max_score: number | null; leader: string | null }[];
  daily: {
    days: { date: string; matches: number; players: number; picks: number; accuracy: number | null }[];
    top: { name: string; points: number; correct: number; total: number }[];
  };
};

function Tile({ label, value, hint }: { label: string; value: number | undefined; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="mt-1 text-3xl font-semibold tabular-nums">{value ?? '—'}</div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', weekday: 'short' });

export default function StatsPage() {
  const { data: s } = useCached<Stats>('/stats');
  const [year, setYear] = useState('all');
  const [q, setQ] = useState('');

  const years = useMemo(() => Array.from(new Set((s?.tournaments || []).map((t) => t.year).filter(Boolean))) as number[], [s]);
  const tournaments = useMemo(() => (s?.tournaments || []).filter((t) =>
    (year === 'all' || String(t.year) === year) && t.name.toLowerCase().includes(q.trim().toLowerCase())), [s, year, q]);
  const dailyDays = useMemo(() => (s?.daily.days || []).filter((d) => d.matches > 0).reverse(), [s]);

  return (
    <>
      <PageHeader title="Статистика" description="Активность считается по прогнозам: сетки, итоговые турниры и Daily." />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="Пользователей" value={s?.totals.users} hint={s ? `+${s.totals.new_7d} за 7 дней` : undefined} />
        <Tile label="Играли хоть раз" value={s?.totals.ever_played} hint="сделали прогноз" />
        <Tile label="Играли за 7 дней" value={s?.totals.active_7d} />
        <Tile label="Играли за 30 дней" value={s?.totals.active_30d} />
        <Tile label="Прогнозов Daily за 7 дней" value={s?.totals.daily_picks_7d} />
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-base">Игроки по неделям</CardTitle>
          <CardDescription>Сколько человек сделали хоть один прогноз за неделю. Наведи на столбик, чтобы увидеть, сколько человек зарегистрировалось за эту неделю.</CardDescription>
        </CardHeader>
        <CardContent>{s ? <WeeklyChart weeks={s.weekly} /> : <div className="h-40 animate-pulse rounded bg-muted" />}</CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-base">Турниры</CardTitle>
          <CardDescription>Участники — у кого есть хотя бы один прогноз на турнир. Очки из таблицы лидеров турнира.</CardDescription>
          <div className="flex flex-wrap gap-2 pt-2">
            <Input className="w-56" placeholder="Поиск по названию" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Все годы</SelectItem>
                {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Турнир</TableHead>
                <TableHead className="text-right">Участники</TableHead>
                <TableHead className="text-right">Средние очки</TableHead>
                <TableHead className="text-right">Лучший</TableHead>
                <TableHead>Лидер</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tournaments.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>
                    <Link href={`/admin/tournaments/${t.id}`} className="hover:underline">{t.name}</Link>
                    <span className="ml-2 text-xs text-muted-foreground">{t.year ?? ''}</span>
                    {t.mode === 'legacy' && <Badge variant="outline" className="ml-2">архив</Badge>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {t.participants ? (
                      <Link href={`/admin/tournaments/${t.id}?tab=picks`} className="hover:underline" title="Посмотреть прогнозы">{t.participants}</Link>
                    ) : 0}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{t.avg_score ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{t.max_score ?? '—'}</TableCell>
                  <TableCell className="text-muted-foreground">{t.leader ?? '—'}</TableCell>
                </TableRow>
              ))}
              {s && tournaments.length === 0 && (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Ничего не найдено</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Daily за 30 дней</CardTitle>
            <CardDescription>Только дни, когда были матчи. Угадано — доля верных прогнозов среди сыгранных матчей.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>День</TableHead>
                  <TableHead className="text-right">Матчи</TableHead>
                  <TableHead className="text-right">Игроки</TableHead>
                  <TableHead className="text-right">Прогнозы</TableHead>
                  <TableHead className="text-right">Угадано</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dailyDays.map((d) => (
                  <TableRow key={d.date}>
                    <TableCell>{day(d.date)}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.matches}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.players}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.picks}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.accuracy === null ? '—' : `${d.accuracy}%`}</TableCell>
                  </TableRow>
                ))}
                {s && dailyDays.length === 0 && (
                  <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Матчей не было</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Топ-10 Daily</CardTitle>
            <CardDescription>Общая таблица Daily за всё время.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Игрок</TableHead>
                  <TableHead className="text-right">Очки</TableHead>
                  <TableHead className="text-right">Угадано</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(s?.daily.top || []).map((u, i) => (
                  <TableRow key={`${u.name}-${i}`}>
                    <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                    <TableCell>{u.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{u.points}</TableCell>
                    <TableCell className="text-right tabular-nums">{u.correct} из {u.total}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
