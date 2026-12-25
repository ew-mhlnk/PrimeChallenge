'use client';

import { useMemo, useState } from 'react';
import PageHeader from '@/components/admin/PageHeader';
import { useCached } from '@/components/admin/useCached';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Person = { user_id: number; name: string; username: string | null; answered: number; skipped: string[]; created_at: string };
type Data = {
  season: number;
  closes_at: string;
  users: number;
  questions: { key: string; title: string; answered: number }[];
  people: Person[];
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const label = (p: Person) => p.name || (p.username ? `@${p.username}` : `ID ${p.user_id}`);

function Tile({ title, value, hint }: { title: string; value: string | number | undefined; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{title}</div>
        <div className="mt-1 text-3xl font-semibold tabular-nums">{value ?? '—'}</div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

export default function PredictionsPage() {
  const { data } = useCached<Data>('/predictions');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('new');

  const total = data?.questions.length ?? 0;
  const people = useMemo(() => {
    const needle = q.trim().toLowerCase().replace(/^@/, '');
    const found = (data?.people || []).filter((p) => `${p.name} ${p.username ?? ''} ${p.user_id}`.toLowerCase().includes(needle));
    // С сервера приходят от новых к старым
    if (sort === 'more') found.sort((a, b) => b.answered - a.answered);
    if (sort === 'less') found.sort((a, b) => a.answered - b.answered);
    return found;
  }, [data, q, sort]);

  const count = data?.people.length ?? 0;
  const full = data?.people.filter((p) => p.answered === total).length ?? 0;
  const average = count ? (data!.people.reduce((sum, p) => sum + p.answered, 0) / count).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : '—';

  return (
    <>
      <PageHeader
        title={data ? `Предсказания на ${data.season}` : 'Предсказания'}
        description={data && `Опрос перед сезоном. Ответы принимаются до ${when(data.closes_at)}.`}
      />

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Tile title="Прошли опрос" value={data && count} hint={data && `${percent(count, data.users)}% от всех пользователей (${data.users})`} />
        <Tile title="Ответили на все вопросы" value={data && full} hint={data && `${percent(full, count)}% от прошедших`} />
        <Tile title="Ответов в среднем" value={data && average} hint={data && `из ${total}`} />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Игроки</CardTitle>
            <CardDescription>На сколько вопросов ответил каждый. Время показано по первому сохранению.</CardDescription>
            <div className="flex flex-wrap gap-2 pt-2">
              <Input className="w-56" placeholder="Имя, username или ID" value={q} onChange={(e) => setQ(e.target.value)} />
              <Select value={sort} onValueChange={setSort}>
                <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">Сначала новые</SelectItem>
                  <SelectItem value="more">Больше ответов</SelectItem>
                  <SelectItem value="less">Меньше ответов</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Игрок</TableHead>
                  <TableHead className="text-right">Ответов</TableHead>
                  <TableHead className="hidden md:table-cell">Пропущено</TableHead>
                  <TableHead className="text-right">Когда</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map((p) => (
                  <TableRow key={p.user_id}>
                    <TableCell className="max-w-[120px] md:max-w-[220px]">
                      <div className="truncate" title={label(p)}>{label(p)}</div>
                      {p.name && p.username && <div className="truncate text-xs text-muted-foreground">@{p.username}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{p.answered} из {total}</TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground md:table-cell">{p.skipped.join(', ') || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap text-right text-muted-foreground tabular-nums">{when(p.created_at)}</TableCell>
                  </TableRow>
                ))}
                {data && people.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground">
                      {count ? 'Никого не нашлось' : 'Опрос ещё никто не прошёл'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Вопросы</CardTitle>
            <CardDescription>Сколько человек ответили на каждый. Первые четыре обязательные, остальные можно пропустить.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {data?.questions.map((item) => (
              <div key={item.key}>
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <span className="min-w-0">{item.title}</span>
                  <span className="shrink-0 tabular-nums">
                    {item.answered} <span className="text-muted-foreground">· {percent(item.answered, count)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${percent(item.answered, count)}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
