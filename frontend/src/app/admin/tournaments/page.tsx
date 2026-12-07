'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, Tournament } from '@/components/admin/api';
import { Field, formatDateTime, fromLocalInput } from '@/components/admin/Field';
import PageHeader from '@/components/admin/PageHeader';
import StatusBadge from '@/components/admin/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const EMPTY = { name: '', dates: '', type: '', tag: '', surface: '', month: '', image_url: '', picks_close_at: '', draw_size: '64' };

function CreateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const create = async () => {
    setSaving(true);
    try {
      const t = await api<Tournament>('/tournaments', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          dates: form.dates || null,
          type: form.type || null,
          tag: form.tag || null,
          surface: form.surface || null,
          month: form.month || null,
          image_url: form.image_url || null,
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
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Новый турнир</DialogTitle>
          <DialogDescription>Сетка создастся пустой, игроков добавишь на следующем шаге.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Название"><Input autoFocus value={form.name} onChange={set('name')} placeholder="Australian Open" /></Field>
          </div>
          <Field label="Размер сетки">
            <Select value={form.draw_size} onValueChange={(v) => setForm({ ...form, draw_size: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {['128', '64', '32', '16', '8'].map((s) => <SelectItem key={s} value={s}>{s} игроков</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Прогнозы закрываются"><Input type="datetime-local" value={form.picks_close_at} onChange={set('picks_close_at')} /></Field>
          <Field label="Даты"><Input value={form.dates} onChange={set('dates')} placeholder="12–26 января" /></Field>
          <Field label="Месяц"><Input value={form.month} onChange={set('month')} placeholder="Январь" /></Field>
          <Field label="Категория"><Input value={form.type} onChange={set('type')} placeholder="Grand Slam / ATP 1000" /></Field>
          <Field label="Тег"><Input value={form.tag} onChange={set('tag')} placeholder="ATP / WTA / ТБШ" /></Field>
          <Field label="Покрытие"><Input value={form.surface} onChange={set('surface')} placeholder="Хард" /></Field>
          <Field label="Картинка (ссылка)"><Input value={form.image_url} onChange={set('image_url')} placeholder="https://…" /></Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button disabled={!form.name.trim() || saving} onClick={create}>Создать</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function TournamentsPage() {
  const router = useRouter();
  const [items, setItems] = useState<Tournament[] | null>(null);
  const [tab, setTab] = useState<'v2' | 'legacy'>('v2');
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    api<Tournament[]>('/tournaments').then(setItems).catch((e) => toast.error(e.message));
  }, []);
  useEffect(load, [load]);

  const visible = (items || []).filter((t) => t.bracket_mode === tab);
  const counts = { v2: (items || []).filter((t) => t.bracket_mode === 'v2').length, legacy: (items || []).filter((t) => t.bracket_mode === 'legacy').length };

  return (
    <>
      <PageHeader title="Турниры" description="Турниры сезона ведутся здесь. Старые остаются в архиве из Google-таблицы.">
        <Button onClick={() => setCreating(true)}><Plus /> Новый турнир</Button>
      </PageHeader>

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'v2' | 'legacy')} className="mb-4">
        <TabsList>
          <TabsTrigger value="v2">Сезон <span className="text-muted-foreground">{counts.v2}</span></TabsTrigger>
          <TabsTrigger value="legacy">Архив <span className="text-muted-foreground">{counts.legacy}</span></TabsTrigger>
        </TabsList>
      </Tabs>

      <Card>
        {items === null ? (
          <p className="p-6 text-sm text-muted-foreground">Загрузка…</p>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-12 text-center">
            <p className="text-muted-foreground">Турниров сезона пока нет</p>
            <Button variant="outline" onClick={() => setCreating(true)}><Plus /> Создать первый</Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-14">ID</TableHead>
                <TableHead>Название</TableHead>
                <TableHead>Даты</TableHead>
                <TableHead>Тег</TableHead>
                <TableHead>Сетка</TableHead>
                <TableHead>Прогнозы до</TableHead>
                <TableHead>Статус</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((t) => (
                <TableRow key={t.id} className="cursor-pointer" onClick={() => router.push(`/admin/tournaments/${t.id}`)}>
                  <TableCell className="text-muted-foreground">{t.id}</TableCell>
                  <TableCell className="font-medium">{t.name}</TableCell>
                  <TableCell className="text-muted-foreground">{t.dates || '—'}</TableCell>
                  <TableCell className="text-muted-foreground">{t.tag || '—'}</TableCell>
                  <TableCell className="text-muted-foreground">{t.draw_size || '—'}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDateTime(t.picks_close_at)}</TableCell>
                  <TableCell><StatusBadge t={t} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <CreateDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
