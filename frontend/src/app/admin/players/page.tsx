'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, GitMerge, Pencil, Plus, Search, Wand2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, NewPlayerItem, Player, playerName } from '@/components/admin/api';
import { Field } from '@/components/admin/Field';
import PageHeader from '@/components/admin/PageHeader';
import ImageField from '@/components/admin/ImageField';
import PlayerCombobox from '@/components/admin/PlayerCombobox';
import PlayersFromSchedule from '@/components/admin/PlayersFromSchedule';
import PlayersSheetCheck from '@/components/admin/PlayersSheetCheck';
import TagBadge from '@/components/admin/TagBadge';
import { useCached } from '@/components/admin/useCached';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Form = { name_en: string; name_ru: string; country: string; photo_url: string; external_key: string; tour: string; aliases: string };
const toForm = (p?: Player | null): Form => ({
  name_en: p?.name_en || '',
  name_ru: p?.name_ru || '',
  country: p?.country || '',
  photo_url: p?.photo_url || '',
  external_key: p?.external_key || '',
  tour: p?.tour || '',
  aliases: (p?.aliases || []).join(', '),
});

function EditDialog({ player, open, onOpenChange, onSaved }: { player: Player | null; open: boolean; onOpenChange: (v: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(toForm(player));
  useEffect(() => setForm(toForm(player)), [player, open]);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const save = async () => {
    try {
      const aliases = form.aliases.split(',').map((a) => a.trim()).filter(Boolean);
      const body = { ...form, external_key: form.external_key || null, tour: form.tour || null, aliases };
      if (player) await api(`/players/${player.id}`, { method: 'PATCH', body });
      else await api('/players', { method: 'POST', body });
      toast.success(player ? 'Сохранено' : 'Игрок добавлен');
      onOpenChange(false);
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{player ? `Игрок #${player.id}` : 'Новый игрок'}</DialogTitle>
          <DialogDescription>Английское имя обязательно, русское показывается русскоязычным участникам.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Имя (EN)"><Input autoFocus value={form.name_en} onChange={set('name_en')} placeholder="Jannik Sinner" /></Field>
          <Field label="Имя (RU)"><Input value={form.name_ru} onChange={set('name_ru')} placeholder="Янник Синнер" /></Field>
          <Field label="Страна"><Input value={form.country} onChange={set('country')} placeholder="ITA" /></Field>
          <Field label="Внешний ID" hint="ID у источника данных, если есть"><Input value={form.external_key} onChange={set('external_key')} /></Field>
          <div className="sm:col-span-2">
            <Field label="Другие написания" hint="Через запятую: так имя может прийти из API или из старых данных, например J. Sinner">
              <Input value={form.aliases} onChange={set('aliases')} placeholder="J. Sinner, Sinner J." />
            </Field>
          </div>
          <div className="sm:col-span-2"><Field label="Тур"><TourPicker value={form.tour} onChange={(v) => setForm({ ...form, tour: v })} /></Field></div>
          <div className="sm:col-span-2"><Field label="Фото"><ImageField value={form.photo_url} onChange={(v) => setForm({ ...form, photo_url: v })} /></Field></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button disabled={!form.name_en.trim()} onClick={save}>{player ? 'Сохранить' : 'Добавить'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MergeDialog({ player, onOpenChange, onDone }: { player: Player | null; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [target, setTarget] = useState<Player | null>(null);
  useEffect(() => setTarget(null), [player]);
  const merge = async () => {
    if (!player || !target) return;
    try {
      await api(`/players/${player.id}/merge-into/${target.id}`, { method: 'POST' });
      toast.success('Дубль объединён');
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Dialog open={!!player} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Объединить дубль</DialogTitle>
          <DialogDescription>
            Запись <b>{playerName(player)}</b> (#{player?.id}) будет удалена. Все сетки и прогнозы перейдут на выбранного игрока.
          </DialogDescription>
        </DialogHeader>
        <Field label="Правильная запись">
          <PlayerCombobox value={target} onChange={setTarget} excludeId={player?.id} placeholder="Найти игрока" />
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button variant="destructive" disabled={!target} onClick={merge}>Объединить</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TourPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-2">
      {(['ATP', 'WTA'] as const).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onChange(value === t ? '' : t)}
          className={cn(
            'h-9 flex-1 rounded-md text-sm font-semibold text-white transition-opacity',
            t === 'ATP' ? 'bg-[#002BFF]' : 'bg-[#7B00FF]',
            value === t ? 'ring-2 ring-ring ring-offset-2 ring-offset-background' : 'opacity-35 hover:opacity-70',
          )}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

type Facets = {
  total: number;
  tours: { ATP: number; WTA: number; none: number };
  countries: { country: string; count: number }[];
  missing_ru: number;
  missing_photo: number;
  in_season: number;
};

const PAGE = 100;

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors',
        active ? 'border-foreground bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

function DuplicatesView({ onMerged }: { onMerged: () => void }) {
  const dups = useCached<Player[][]>('/players/duplicates');
  const merge = async (src: Player, dst: Player) => {
    try {
      await api(`/players/${src.id}/merge-into/${dst.id}`, { method: 'POST' });
      toast.success(`${src.name_en} → ${dst.name_en}`);
      dups.reload();
      onMerged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  if (!dups.data) return <Card className="p-6 text-sm text-muted-foreground">Ищу похожие имена…</Card>;
  if (dups.data.length === 0) return <Card className="p-10 text-center text-muted-foreground">Дублей не нашлось</Card>;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Похожие записи: одинаковое имя без учёта регистра, акцентов и дефисов, или одинаковое русское имя. Нажми «оставить» у правильной записи, остальные объединятся с ней.
      </p>
      {dups.data.map((g) => (
        <Card key={g.map((p) => p.id).join('-')} className="divide-y">
          {g.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
              <span className="w-12 text-muted-foreground">#{p.id}</span>
              <span className="font-medium">{p.name_en}</span>
              <span className="text-muted-foreground">{p.name_ru || '—'}</span>
              <span className="text-muted-foreground">{p.country || ''}</span>
              {p.tour && <TagBadge tag={p.tour} />}
              <Button size="sm" variant="outline" className="ml-auto" onClick={async () => {
                for (const other of g) if (other.id !== p.id) await merge(other, p);
              }}>
                <GitMerge /> Оставить эту
              </Button>
            </div>
          ))}
        </Card>
      ))}
    </div>
  );
}

export default function PlayersPage() {
  const [view, setView] = useState<'all' | 'new' | 'dups' | 'sheet'>('all');
  const [q, setQ] = useState('');
  const [missingRu, setMissingRu] = useState(false);
  const [missingPhoto, setMissingPhoto] = useState(false);
  const [inSeason, setInSeason] = useState(false);
  const [tour, setTour] = useState<string>('all');
  const [country, setCountry] = useState<string>('all');
  const [sort, setSort] = useState('name');
  const [limit, setLimit] = useState(PAGE);
  const [data, setData] = useState<{ total: number; items: Player[] } | null>(null);
  const facets = useCached<Facets>('/players/facets');
  const fresh = useCached<NewPlayerItem[]>('/players/from-schedule');
  const [editing, setEditing] = useState<Player | null | undefined>(undefined);
  const [merging, setMerging] = useState<Player | null>(null);
  const [busy, setBusy] = useState(false);

  const query = useMemo(() => {
    const p = new URLSearchParams({ limit: String(limit), sort });
    if (q.trim()) p.set('q', q.trim());
    if (missingRu) p.set('missing_ru', 'true');
    if (missingPhoto) p.set('missing_photo', 'true');
    if (inSeason) p.set('in_season', 'true');
    if (tour !== 'all') p.set('tour', tour);
    if (country !== 'all') p.set('country', country);
    return p.toString();
  }, [q, missingRu, missingPhoto, inSeason, tour, country, sort, limit]);

  const load = useCallback(() => {
    api<{ total: number; items: Player[] }>(`/players?${query}`)
      .then(setData)
      .catch((e) => toast.error(e.message));
  }, [query]);

  const reloadAll = () => {
    load();
    facets.reload();
  };

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => setLimit(PAGE), [q, missingRu, missingPhoto, inSeason, tour, country, sort]);

  const run = async (path: string, done: (r: Record<string, number>) => string) => {
    setBusy(true);
    try {
      const r = await api<Record<string, number>>(path, { method: 'POST' });
      toast.success(done(r), { duration: 6000 });
      reloadAll();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const f = facets.data;
  const anyFilter = q || missingRu || missingPhoto || inSeason || tour !== 'all' || country !== 'all';

  return (
    <>
      <PageHeader title="Игроки" description={f ? `Всего ${f.total} · без перевода ${f.missing_ru} · без фото ${f.missing_photo}` : undefined}>
        <Button variant="outline" disabled={busy} onClick={() => run('/players/guess-tour', (r) => `Тур определён у ${r.updated} игроков`)}
          title="Проставить ATP/WTA по турнирам, где игрок встречался">
          <Wand2 /> Определить тур
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => run('/players/import-dictionary', (r) => `Из таблицы: ${r.total}. Добавлено ${r.created}, дополнено ${r.updated}`)}
          title="Подтянуть имена EN/RU и флаги из листа DICTIONARY">
          <Download /> Импорт из таблицы
        </Button>
        <Button onClick={() => setEditing(null)}><Plus /> Добавить игрока</Button>
      </PageHeader>

      <Tabs value={view} onValueChange={(v) => setView(v as 'all' | 'new' | 'dups' | 'sheet')} className="mb-4">
        <TabsList className="max-w-full justify-start overflow-x-auto overflow-y-hidden">
          <TabsTrigger value="all">Все игроки</TabsTrigger>
          <TabsTrigger value="new">
            Из расписания{fresh.data?.length ? <Badge className="px-1.5 tabular-nums">{fresh.data.length}</Badge> : null}
          </TabsTrigger>
          <TabsTrigger value="dups">Дубли</TabsTrigger>
          <TabsTrigger value="sheet">Сверка с Players</TabsTrigger>
        </TabsList>
      </Tabs>

      {view === 'new' ? (
        <PlayersFromSchedule items={fresh.data} onSaved={() => { fresh.reload(); reloadAll(); }} />
      ) : view === 'sheet' ? (
        <PlayersSheetCheck onSaved={reloadAll} />
      ) : view === 'dups' ? (
        <DuplicatesView onMerged={reloadAll} />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Имя EN, RU или другое написание" />
            </div>
            <Select value={tour} onValueChange={setTour}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Все туры</SelectItem>
                <SelectItem value="ATP">ATP {f ? `· ${f.tours.ATP}` : ''}</SelectItem>
                <SelectItem value="WTA">WTA {f ? `· ${f.tours.WTA}` : ''}</SelectItem>
                <SelectItem value="none">Тур не указан {f ? `· ${f.tours.none}` : ''}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={country} onValueChange={setCountry}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Все страны</SelectItem>
                {(f?.countries || []).map((c) => <SelectItem key={c.country} value={c.country}>{c.country} · {c.count}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="name">По имени EN</SelectItem>
                <SelectItem value="name_ru">По имени RU</SelectItem>
                <SelectItem value="newest">Сначала новые</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Chip active={inSeason} onClick={() => setInSeason(!inSeason)}>В сезоне {f ? f.in_season : ''}</Chip>
            <Chip active={missingRu} onClick={() => setMissingRu(!missingRu)}>Без русского имени {f ? f.missing_ru : ''}</Chip>
            <Chip active={missingPhoto} onClick={() => setMissingPhoto(!missingPhoto)}>Без фото {f ? f.missing_photo : ''}</Chip>
            {anyFilter && (
              <Button variant="ghost" size="sm" onClick={() => { setQ(''); setMissingRu(false); setMissingPhoto(false); setInSeason(false); setTour('all'); setCountry('all'); }}>
                Сбросить
              </Button>
            )}
            {data && <span className="ml-auto text-sm text-muted-foreground">Найдено: {data.total}</span>}
          </div>

          <Card>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-12" />
                  <TableHead>Имя (EN)</TableHead>
                  <TableHead>Имя (RU)</TableHead>
                  <TableHead>Тур</TableHead>
                  <TableHead>Страна</TableHead>
                  <TableHead className="w-24 text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.items.map((p) => (
                  <TableRow key={p.id} className="cursor-pointer" onClick={() => setEditing(p)}>
                    <TableCell>
                      {p.photo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.photo_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
                          {p.name_en.split(' ').map((w) => w[0]).slice(0, 2).join('')}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="font-medium">{p.name_en} <span className="text-xs font-normal text-muted-foreground">#{p.id}</span></TableCell>
                    <TableCell>{p.name_ru || <Badge variant="warning">нет перевода</Badge>}</TableCell>
                    <TableCell>{p.tour ? <TagBadge tag={p.tour} /> : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-muted-foreground">{p.country || '—'}</TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" title="Изменить" onClick={() => setEditing(p)}><Pencil /></Button>
                        <Button size="icon" variant="ghost" title="Объединить дубль" onClick={() => setMerging(p)}><GitMerge /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {data && data.items.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">Никого не нашлось</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
          {data && data.items.length < data.total && (
            <div className="mt-4 flex justify-center">
              <Button variant="outline" onClick={() => setLimit(limit + PAGE)}>Показать ещё ({data.total - data.items.length})</Button>
            </div>
          )}
        </>
      )}

      <EditDialog player={editing ?? null} open={editing !== undefined} onOpenChange={(v) => !v && setEditing(undefined)} onSaved={reloadAll} />
      <MergeDialog player={merging} onOpenChange={(v) => !v && setMerging(null)} onDone={reloadAll} />
    </>
  );
}
