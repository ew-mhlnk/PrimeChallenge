'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, Tournament } from '@/components/admin/api';
import { Field, formatDateTime, fromLocalInput } from '@/components/admin/Field';
import { useCached } from '@/components/admin/useCached';
import { readListView, useListView } from '@/components/admin/useListView';
import PageHeader from '@/components/admin/PageHeader';
import StatusBadge from '@/components/admin/StatusBadge';
import DateRangeFields from '@/components/admin/DateRangeFields';
import { DrawPostsButton } from '@/components/admin/DrawPosts';
import LegacyDrawSync from '@/components/admin/LegacyDrawSync';
import LegacyGaps from '@/components/admin/LegacyGaps';
import ImageField from '@/components/admin/ImageField';
import TagBadge, { normalizeTag, TagPicker } from '@/components/admin/TagBadge';
import ColumnHead, { Sort } from '@/components/admin/ColumnHead';
import { STATUS_LABELS } from '@/components/admin/api';
import { Checkbox } from '@/components/ui/checkbox';
import { isTeamEvent } from '@/lib/teamEvent';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const EMPTY = {
  name: '', start_date: '', end_date: '', type: '', tag: '', surface: '', image_url: '', description: '', defending_champion: '', picks_close_at: '', draw_size: '64',
};

function CreateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const create = async () => {
    setSaving(true);
    try {
      const t = await api<Tournament>('/tournaments', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          start_date: form.start_date || null,
          end_date: form.end_date || null,
          type: form.type.trim() || null,
          tag: form.tag || null,
          surface: form.surface.trim() || null,
          image_url: form.image_url.trim() || null,
          description: form.description.trim() || null,
          defending_champion: form.defending_champion.trim() || null,
          picks_close_at: fromLocalInput(form.picks_close_at),
          draw_size: Number(form.draw_size),
        },
      });
      toast.success('Турнир создан');
      router.push(`/admin/tournaments/${t.id}`);
    } catch (e) {
      toast.error((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Новый турнир</DialogTitle>
          <DialogDescription>Сетка создастся пустой, игроков добавишь на следующем шаге.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Название"><Input autoFocus value={form.name} onChange={set('name')} placeholder="Australian Open" /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Checkbox checked={isTeamEvent(form)} onCheckedChange={(v) => setForm({ ...form, type: v === true ? 'United Cup' : '', draw_size: v === true ? '8' : '64' })} />
            United Cup: играют страны, плей-офф на 8 команд
          </label>
          <div className="sm:col-span-2">
            <Field label="Тег"><TagPicker value={form.tag} onChange={(v) => setForm({ ...form, tag: v })} /></Field>
          </div>
          <DateRangeFields start={form.start_date} end={form.end_date} onChange={(a, b) => setForm({ ...form, start_date: a, end_date: b })} />
          <Field label="Размер сетки">
            <Select value={form.draw_size} onValueChange={(v) => setForm({ ...form, draw_size: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {['128', '64', '32', '16', '8'].map((s) => <SelectItem key={s} value={s}>{s} игроков</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Прогнозы закрываются" hint="Можно не заполнять: сервер поставит время первого матча основной сетки"><Input type="datetime-local" value={form.picks_close_at} onChange={set('picks_close_at')} /></Field>
          <Field label="Категория"><Input value={form.type} onChange={set('type')} placeholder="Grand Slam / ATP 1000" /></Field>
          <Field label="Покрытие"><Input value={form.surface} onChange={set('surface')} placeholder="Хард" /></Field>
          <div className="sm:col-span-2">
            <Field label="Действующий чемпион"><Input value={form.defending_champion} onChange={set('defending_champion')} placeholder="Я. Синнер" /></Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Картинка"><ImageField value={form.image_url} onChange={(v) => setForm({ ...form, image_url: v })} /></Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Описание" hint="Показывается игрокам на странице турнира">
              <Textarea rows={3} value={form.description} onChange={set('description')} placeholder="Первый турнир Большого шлема в сезоне…" />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button disabled={!form.name.trim() || saving} onClick={create}>Создать</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type View = { query: string; sort: Sort; filters: Record<string, string[]> };

type Controls = {
  sort: Sort;
  onSort: (s: Sort) => void;
  filters: Record<string, string[]>;
  setFilter: (k: string, v: string[]) => void;
  options: Record<string, { value: string; label: string; count: number }[]>;
};

function TournamentTable({ items, legacy, c }: { items: Tournament[]; legacy: boolean; c?: Controls }) {
  const head = (label: string, sortKey?: string, filterKey?: string) => c ? (
    <ColumnHead
      label={label} sortKey={sortKey} sort={c.sort} onSort={c.onSort}
      filter={filterKey ? { options: c.options[filterKey] || [], selected: c.filters[filterKey] || [], onChange: (v) => c.setFilter(filterKey, v) } : undefined}
    />
  ) : label;
  const router = useRouter();
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="w-14">ID</TableHead>
          <TableHead>{head('Название', 'name')}</TableHead>
          <TableHead>{head('Даты', 'date')}</TableHead>
          <TableHead>{head('Тег', 'tag', 'tag')}</TableHead>
          {!legacy && <TableHead>{head('Сетка', 'size', 'size')}</TableHead>}
          {!legacy && <TableHead>{head('Прогнозы до', 'close')}</TableHead>}
          <TableHead>{head('Статус', 'status', 'status')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((t) => (
          <TableRow key={t.id} className="cursor-pointer" onClick={() => router.push(`/admin/tournaments/${t.id}`)}>
            <TableCell className="text-muted-foreground">{t.id}</TableCell>
            <TableCell className="font-medium">{t.name}</TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{t.dates || '—'}</TableCell>
            <TableCell><TagBadge tag={t.tag} /></TableCell>
            {!legacy && <TableCell className="text-muted-foreground">{t.draw_size || '—'}</TableCell>}
            {!legacy && <TableCell className="text-muted-foreground">{formatDateTime(t.picks_close_at)}</TableCell>}
            <TableCell><StatusBadge t={t} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Count({ n }: { n: number | null }) {
  return n === null ? <span className="inline-block h-3 w-5 animate-pulse rounded bg-muted-foreground/20" /> : <span className="text-muted-foreground">{n}</span>;
}

export default function TournamentsPage() {
  const items = useCached<Tournament[]>('/tournaments').data ?? null;
  const [creating, setCreating] = useState(false);

  // Вкладка хранится в адресе (?tab=archive), чтобы «назад» из турнира возвращал туда же.
  // Next сам подхватывает replaceState и обновляет useSearchParams.
  const tab = useSearchParams().get('tab') === 'archive' ? 'legacy' : 'v2';
  const setTab = (v: 'v2' | 'legacy') =>
    window.history.replaceState(null, '', v === 'legacy' ? '/admin/tournaments?tab=archive' : '/admin/tournaments');

  const season = useMemo(() => (items || []).filter((t) => t.bracket_mode === 'v2'), [items]);
  const [initial] = useState(() => readListView<View>());
  const [query, setQuery] = useState(initial?.query ?? '');
  const [sort, setSort] = useState<Sort>(initial?.sort ?? { key: 'date', dir: 'asc' });
  const [filters, setFilters] = useState<Record<string, string[]>>(initial?.filters ?? {});
  const view = useMemo<View>(() => ({ query, sort, filters }), [query, sort, filters]);
  useListView(view, tab, items !== null);
  const colValue = (t: Tournament, k: string) =>
    k === 'tag' ? normalizeTag(t.tag) || '—' : k === 'size' ? (t.draw_size ? String(t.draw_size) : '—') : t.status || 'PLANNED';
  const options = useMemo(() => {
    const out: Controls['options'] = {};
    for (const k of ['tag', 'size', 'status']) {
      const counts = new Map<string, number>();
      season.forEach((t) => counts.set(colValue(t, k), (counts.get(colValue(t, k)) || 0) + 1));
      out[k] = Array.from(counts.entries())
        .sort(([a], [b]) => (k === 'size' ? Number(b) - Number(a) : a.localeCompare(b, 'ru')))
        .map(([value, count]) => ({ value, count, label: k === 'status' ? STATUS_LABELS[value] || value : k === 'size' && value !== '—' ? `${value} игроков` : value }));
    }
    return out;
  }, [season]);
  const STATUS_ORDER = ['PLANNED', 'ACTIVE', 'CLOSED', 'COMPLETED'];
  // Фильтры колонок + поиск; по умолчанию — по датам с группировкой по месяцам,
  // при сортировке по другой колонке — одним списком.
  const seasonGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = season
      .filter((t) => Object.entries(filters).every(([k, v]) => !v.length || v.includes(colValue(t, k))))
      .filter((t) => !q || t.name.toLowerCase().includes(q));
    const key = (t: Tournament): string | number => {
      switch (sort.key) {
        case 'name': return t.name.toLowerCase();
        case 'tag': return normalizeTag(t.tag) || '';
        case 'size': return t.draw_size || 0;
        case 'close': return t.picks_close_at || '9999';
        case 'status': return STATUS_ORDER.indexOf(t.status || 'PLANNED');
        default: return t.start_date || '9999';
      }
    };
    list.sort((a, b) => {
      const x = key(a), y = key(b);
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ru');
      return (sort.dir === 'asc' ? r : -r) || (a.start_date || '9999').localeCompare(b.start_date || '9999');
    });
    if (sort.key !== 'date') return [['', list] as const];
    const groups = new Map<string, Tournament[]>();
    for (const t of list) {
      const k = t.start_date ? t.start_date.slice(0, 7) : '';
      groups.set(k, [...(groups.get(k) || []), t]);
    }
    return Array.from(groups.entries()).map(([k, l]) => [
      k ? new Date(`${k}-01T00:00:00`).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(' г.', '') : 'Без даты',
      l,
    ] as const);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season, filters, query, sort]);
  const controls: Controls = {
    sort, onSort: setSort, filters, options,
    setFilter: (k, v) => setFilters((f) => ({ ...f, [k]: v })),
  };
  const anyFilter = Object.values(filters).some((v) => v.length) || !!query.trim();
  const archive = useMemo(() => (items || []).filter((t) => t.bracket_mode === 'legacy'), [items]);
  const archiveByYear = useMemo(() => {
    const groups = new Map<string, Tournament[]>();
    for (const t of archive) {
      const k = t.year ? String(t.year) : 'Без года';
      groups.set(k, [...(groups.get(k) || []), t]);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => (a === 'Без года' ? 1 : b === 'Без года' ? -1 : Number(b) - Number(a)));
  }, [archive]);

  return (
    <>
      <PageHeader title="Турниры" description="Турниры сезона ведутся здесь. Прошлые сезоны лежат в архиве.">
        <DrawPostsButton />
        <Button onClick={() => setCreating(true)}><Plus /> Новый турнир</Button>
      </PageHeader>

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'v2' | 'legacy')} className="mb-4">
        <TabsList>
          <TabsTrigger value="v2" className="gap-1.5">Сезон <Count n={items ? season.length : null} /></TabsTrigger>
          <TabsTrigger value="legacy" className="gap-1.5">Архив <Count n={items ? archive.length : null} /></TabsTrigger>
        </TabsList>
      </Tabs>

      {items === null ? (
        <Card>
          <div className="grid gap-3 p-6">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-6 animate-pulse rounded bg-muted" />)}
          </div>
        </Card>
      ) : tab === 'v2' ? (
        season.length === 0 ? (
          <Card>
            <div className="flex flex-col items-center gap-3 p-12 text-center">
              <p className="text-muted-foreground">Турниров сезона пока нет</p>
              <Button variant="outline" onClick={() => setCreating(true)}><Plus /> Создать первый</Button>
            </div>
          </Card>
        ) : (
          <div className="grid gap-6">
            <div className="flex flex-wrap items-center gap-2">
              <Input className="w-64" placeholder="Поиск по названию" value={query} onChange={(e) => setQuery(e.target.value)} />
              {anyFilter && (
                <Button variant="ghost" size="sm" onClick={() => { setFilters({}); setQuery(''); }}>Сбросить фильтры</Button>
              )}
              <span className="ml-auto text-xs text-muted-foreground">Клик по заголовку — сортировка, воронка — фильтр</span>
            </div>
            {seasonGroups.every(([, l]) => l.length === 0) && <Card><p className="p-6 text-sm text-muted-foreground">Ничего не найдено</p></Card>}
            {seasonGroups.filter(([, l]) => l.length > 0).map(([label, list]) => (
              <section key={label || 'all'}>
                {label && (
                  <h2 className="mb-2 flex items-baseline gap-2 text-lg font-semibold first-letter:uppercase">
                    {label} <span className="text-sm font-normal text-muted-foreground">{list.length}</span>
                  </h2>
                )}
                <Card><TournamentTable items={list} legacy={false} c={controls} /></Card>
              </section>
            ))}
          </div>
        )
      ) : archive.length === 0 ? (
        <Card><p className="p-6 text-sm text-muted-foreground">Архив пуст</p></Card>
      ) : (
        <div className="grid gap-6">
          <LegacyDrawSync />
          <LegacyGaps />
          {archiveByYear.map(([year, list]) => (
            <section key={year}>
              <h2 className="mb-2 flex items-baseline gap-2 text-lg font-semibold">
                {year} <span className="text-sm font-normal text-muted-foreground">{list.length}</span>
              </h2>
              <Card><TournamentTable items={list} legacy /></Card>
            </section>
          ))}
        </div>
      )}

      <CreateDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
