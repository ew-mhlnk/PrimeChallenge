'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, GitMerge, Pencil, Plus, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, Player, playerName } from '@/components/admin/api';
import { Field } from '@/components/admin/Field';
import PageHeader from '@/components/admin/PageHeader';
import PlayerCombobox from '@/components/admin/PlayerCombobox';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Form = { name_en: string; name_ru: string; country: string; photo_url: string; external_key: string };
const toForm = (p?: Player | null): Form => ({
  name_en: p?.name_en || '',
  name_ru: p?.name_ru || '',
  country: p?.country || '',
  photo_url: p?.photo_url || '',
  external_key: p?.external_key || '',
});

function EditDialog({ player, open, onOpenChange, onSaved }: { player: Player | null; open: boolean; onOpenChange: (v: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(toForm(player));
  useEffect(() => setForm(toForm(player)), [player, open]);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const save = async () => {
    try {
      const body = { ...form, external_key: form.external_key || null };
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
          <div className="sm:col-span-2"><Field label="Фото (ссылка)"><Input value={form.photo_url} onChange={set('photo_url')} placeholder="https://…" /></Field></div>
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

export default function PlayersPage() {
  const [q, setQ] = useState('');
  const [missingRu, setMissingRu] = useState(false);
  const [data, setData] = useState<{ total: number; items: Player[] } | null>(null);
  const [editing, setEditing] = useState<Player | null | undefined>(undefined);
  const [merging, setMerging] = useState<Player | null>(null);
  const [importing, setImporting] = useState(false);

  const importFromSheet = async () => {
    setImporting(true);
    try {
      const r = await api<{ created: number; updated: number; unchanged: number; total: number }>('/players/import-dictionary', { method: 'POST' });
      toast.success(`Из таблицы: ${r.total}. Добавлено ${r.created}, дополнено ${r.updated}, без изменений ${r.unchanged}`, { duration: 6000 });
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const load = useCallback(() => {
    api<{ total: number; items: Player[] }>(`/players?limit=200&q=${encodeURIComponent(q)}&missing_ru=${missingRu}`)
      .then(setData)
      .catch((e) => toast.error(e.message));
  }, [q, missingRu]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <>
      <PageHeader title="Игроки" description={data ? `Всего: ${data.total}` : undefined}>
        <Button variant="outline" disabled={importing} onClick={importFromSheet} title="Подтянуть имена EN/RU и флаги из листа DICTIONARY">
          <Download /> {importing ? 'Импорт…' : 'Импорт из таблицы'}
        </Button>
        <Button onClick={() => setEditing(null)}><Plus /> Добавить игрока</Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-4">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по имени" />
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="missing" checked={missingRu} onCheckedChange={(v) => setMissingRu(v === true)} />
          <Label htmlFor="missing" className="font-normal text-muted-foreground">Только без русского имени</Label>
        </div>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-14">ID</TableHead>
              <TableHead>Имя (EN)</TableHead>
              <TableHead>Имя (RU)</TableHead>
              <TableHead>Страна</TableHead>
              <TableHead className="w-24 text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.items.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="text-muted-foreground">{p.id}</TableCell>
                <TableCell className="font-medium">{p.name_en}</TableCell>
                <TableCell>{p.name_ru || <Badge variant="warning">нет перевода</Badge>}</TableCell>
                <TableCell className="text-muted-foreground">{p.country || '—'}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="icon" variant="ghost" title="Изменить" onClick={() => setEditing(p)}><Pencil /></Button>
                    <Button size="icon" variant="ghost" title="Объединить дубль" onClick={() => setMerging(p)}><GitMerge /></Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {data && data.items.length === 0 && (
              <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">Никого не нашлось</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <EditDialog player={editing ?? null} open={editing !== undefined} onOpenChange={(v) => !v && setEditing(undefined)} onSaved={load} />
      <MergeDialog player={merging} onOpenChange={(v) => !v && setMerging(null)} onDone={load} />
    </>
  );
}
