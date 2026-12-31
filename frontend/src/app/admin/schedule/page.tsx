'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FileText, RefreshCw } from 'lucide-react';
import { ScheduleData, ScheduleMatch } from '@/components/admin/api';
import { formatDateTime } from '@/components/admin/Field';
import PageHeader from '@/components/admin/PageHeader';
import { ScheduleNotifyButton, SchedulePostSheet } from '@/components/admin/SchedulePost';
import { ScheduleSheetButton } from '@/components/admin/ScheduleSheet';
import { SiteLink } from '@/components/admin/SiteCheck';
import { useCached } from '@/components/admin/useCached';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' });
const moscow = (iso: string, day: string) => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });
  const date = d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Moscow' });
  return date === day ? time : `${time}, ${dayLabel(date)}`; // в Австралии утро, в Москве ещё вчера
};

const TEXTS: [RegExp, string][] = [
  [/^starts? at/i, 'Начало в'],
  [/^not before/i, 'Не ранее'],
  [/^followed by/i, 'Следом'],
];
const siteTime = (s: string) => TEXTS.reduce((a, [from, to]) => a.replace(from, to), s);

function changeText(m: ScheduleMatch): string | null {
  const c = m.changes;
  if (!c) return null;
  const parts = [
    c.day && dayLabel(c.day),
    c.court,
    c.starts_at ? `${moscow(c.starts_at, c.day || m.day)} МСК` : c.time_text && siteTime(c.time_text),
  ].filter(Boolean);
  return parts.length ? `Было: ${parts.join(' · ')}` : null;
}

const STATUS: Record<string, { label: string; cls: string }> = {
  live: { label: 'Идёт', cls: 'border-destructive/60 text-destructive' },
  finished: { label: 'Завершён', cls: 'border-success/50 text-success' },
  cancelled: { label: 'Отменён', cls: 'text-muted-foreground' },
};

function Row({ m }: { m: ScheduleMatch }) {
  const changed = changeText(m);
  const status = STATUS[m.status];
  return (
    <li className={cn('grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 px-4 py-3 text-sm', changed && 'bg-warning/10')}>
      <span className="tabular-nums text-muted-foreground">{m.position}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {m.expected_at && <span className="font-medium tabular-nums">{moscow(m.expected_at, m.day)} МСК</span>}
          {m.time_text && <span className="text-muted-foreground">{siteTime(m.time_text)}</span>}
          {status && <Badge variant="outline" className={cn('ml-auto', status.cls)}>{status.label}</Badge>}
        </div>
        <div className="mt-0.5 break-words">{m.player1} <span className="text-muted-foreground">—</span> {m.player2}</div>
        {m.round && <div className="text-xs text-muted-foreground">{m.round}</div>}
        {changed && <div className="mt-1 text-xs text-warning">{changed}</div>}
      </div>
    </li>
  );
}

export default function SchedulePage() {
  const { data, reload, refreshing } = useCached<ScheduleData>('/schedule');
  const [picked, setPicked] = useState<string | null>(null);
  const [tid, setTid] = useState('all');
  const [kind, setKind] = useState('all');
  const [postDay, setPostDay] = useState<string | null>(null);

  // Ссылка из сообщения бота открывает сразу пост нужного дня
  useEffect(() => {
    const day = new URLSearchParams(window.location.search).get('post');
    if (day && /^\d{4}-\d\d-\d\d$/.test(day)) {
      setPicked(day);
      setPostDay(day);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(reload, 60_000);
    return () => clearInterval(timer);
  }, [reload]);

  const shown = useMemo(
    () => (data?.matches || []).filter((m) => (tid === 'all' || String(m.tournament_id) === tid) && (kind === 'all' || m.kind === kind)),
    [data, tid, kind],
  );
  const days = useMemo(() => [...new Set(shown.map((m) => m.day))].sort(), [shown]);
  const today = new Date().toLocaleDateString('sv-SE');
  const day = picked && days.includes(picked) ? picked : days.find((d) => d >= today) || days[days.length - 1];

  const blocks = useMemo(() => {
    const out: { id: number; courts: { name: string; matches: ScheduleMatch[] }[] }[] = [];
    for (const m of shown) {
      if (m.day !== day) continue;
      let block = out.find((b) => b.id === m.tournament_id);
      if (!block) out.push((block = { id: m.tournament_id, courts: [] }));
      let court = block.courts.find((c) => c.name === m.court);
      if (!court) block.courts.push((court = { name: m.court, matches: [] }));
      court.matches.push(m);
    }
    return out;
  }, [shown, day]);

  const tournaments = data?.tournaments || [];
  const troubles = tournaments.filter((t) => t.schedule_auto && t.schedule_error);

  return (
    <>
      <PageHeader title="Расписание" description="По кортам, с сайтов туров. День по месту проведения, время московское.">
        <ScheduleSheetButton />
        <ScheduleNotifyButton />
        <Button variant="outline" size="sm" onClick={reload} disabled={refreshing}>
          <RefreshCw className={refreshing ? 'animate-spin' : ''} /> Обновить
        </Button>
      </PageHeader>

      {data && tournaments.length === 0 && (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Пока нет расписаний. У турниров ATP и WTA ссылка на файл появится сама за 4 дня до старта. Другую можно вставить руками: открой <Link href="/admin/tournaments" className="underline underline-offset-2 hover:text-foreground">турнир</Link>, вкладка «Настройки».
          </CardContent>
        </Card>
      )}

      {troubles.map((t) => (
        <div key={t.id} className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <AlertTriangle className="h-4 w-4 text-warning" />
          <span>{t.name}: {t.schedule_error}</span>
        </div>
      ))}

      {tournaments.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Select value={tid} onValueChange={setTid}>
            <SelectTrigger className="w-56" aria-label="Турнир"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Все турниры</SelectItem>
              {tournaments.map((t) => <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={kind} onValueChange={setKind}>
            <SelectTrigger className="w-44" aria-label="Разряд"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Все матчи</SelectItem>
              <SelectItem value="singles">Одиночные</SelectItem>
              <SelectItem value="doubles">Пары</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {days.length > 0 && (
        <div className="mb-6 flex gap-2 overflow-x-auto pb-1">
          {days.map((d) => (
            <Button key={d} size="sm" variant={d === day ? 'default' : 'outline'} aria-pressed={d === day} className="shrink-0" onClick={() => setPicked(d)}>
              {dayLabel(d)}
            </Button>
          ))}
        </div>
      )}

      {day && (
        <Button className="mb-6" onClick={() => setPostDay(day)}><FileText /> Пост для Telegram</Button>
      )}
      <SchedulePostSheet day={postDay} title={postDay ? dayLabel(postDay) : ''} tournamentId={tid} onClose={() => setPostDay(null)} />

      <div className="grid gap-8">
        {blocks.map((b) => {
          const t = tournaments.find((x) => x.id === b.id);
          return (
            <section key={b.id}>
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <h2 className="text-lg font-semibold">
                  <Link href={`/admin/tournaments/${b.id}?tab=settings`} className="hover:underline">{t?.name}</Link>
                </h2>
                {t?.schedule_checked_at && <span className="text-xs text-muted-foreground">проверено {formatDateTime(t.schedule_checked_at)}</span>}
                {t?.schedule_url && <span className="ml-auto"><SiteLink href={t.schedule_url}>На сайте</SiteLink></span>}
              </div>
              <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
                {b.courts.map((c) => (
                  <Card key={c.name}>
                    <CardHeader className="border-b p-4"><CardTitle className="text-base">{c.name}</CardTitle></CardHeader>
                    <ul className="divide-y">{c.matches.map((m) => <Row key={m.id} m={m} />)}</ul>
                  </Card>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
