'use client';

import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { Field } from '@/components/admin/Field';
import PageHeader from '@/components/admin/PageHeader';
import { api } from '@/components/admin/api';
import { useCached } from '@/components/admin/useCached';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

type AdminRoom = {
  code: string; name: string; owner_name: string; members_count: number; is_private: boolean;
  by_tasks: boolean; description: string | null; description_en: string | null;
  reports: number; reasons: string[]; created_at: string | null;
};

const toForm = (r: AdminRoom | null) => ({ name: r?.name || '', description: r?.description || '', description_en: r?.description_en || '' });

/** Комната за задания: новая (room = null) или правка */
function TaskRoomDialog({ room, open, onOpenChange, onSaved }: { room: AdminRoom | null; open: boolean; onOpenChange: (v: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState(toForm(room));
  const [busy, setBusy] = useState(false);
  useEffect(() => setForm(toForm(room)), [room, open]);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const save = async () => {
    setBusy(true);
    try {
      await api(room ? `/rooms/${room.code}` : '/rooms', { method: room ? 'PATCH' : 'POST', body: form });
      toast.success(room ? 'Сохранено' : 'Комната создана');
      onOpenChange(false);
      onSaved();
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{room ? 'Комната за задания' : 'Новая комната за задания'}</DialogTitle>
          <DialogDescription>Сразу появится у всех в каталоге комнат. Войти в неё пока нельзя: игроки увидят, что задания скоро будут.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field label="Название"><Input autoFocus maxLength={60} value={form.name} onChange={set('name')} placeholder="Розыгрыш к Australian Open" /></Field>
          <Field label="Описание" hint="Что разыгрывается и кто проводит"><Textarea rows={4} maxLength={500} value={form.description} onChange={set('description')} /></Field>
          <Field label="Описание на английском" hint="Для тех, кто выбрал английский. Пока пусто, они видят русское"><Textarea rows={4} maxLength={500} value={form.description_en} onChange={set('description_en')} /></Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button disabled={busy || !form.name.trim()} onClick={save}>{room ? 'Сохранить' : 'Создать'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminRoomsPage() {
  const [q, setQ] = useState('');
  const path = `/rooms${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`;
  const { data, reload } = useCached<AdminRoom[]>(path);
  const [busy, setBusy] = useState('');
  const [dialog, setDialog] = useState<{ open: boolean; room: AdminRoom | null }>({ open: false, room: null });

  const run = async (code: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(code);
    try { await fn(); toast.success(ok); await reload(); } catch (e) { toast.error((e as Error).message); }
    setBusy('');
  };
  const remove = (r: AdminRoom) => {
    if (!window.confirm(`Удалить комнату «${r.name}» у всех ${r.members_count} участников?`)) return;
    run(r.code, () => api(`/rooms/${r.code}`, { method: 'DELETE' }), 'Комната удалена');
  };
  const dismiss = (r: AdminRoom) => run(r.code, () => api(`/rooms/${r.code}/dismiss`, { method: 'POST' }), 'Жалобы сняты');

  return (
    <>
      <PageHeader title="Комнаты" description="Комнаты с жалобами наверху. Если всё в порядке — сними жалобы, если нет — удали комнату.">
        <Button onClick={() => setDialog({ open: true, room: null })}><Plus /> Комната за задания</Button>
      </PageHeader>
      <TaskRoomDialog room={dialog.room} open={dialog.open} onOpenChange={(open) => setDialog((d) => ({ ...d, open }))} onSaved={reload} />
      <div className="mb-4">
        <Input className="w-64" placeholder="Название или код" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Комната</TableHead>
                <TableHead>Создатель</TableHead>
                <TableHead className="text-right">Участники</TableHead>
                <TableHead>Жалобы</TableHead>
                <TableHead className="text-right">Действия</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data || []).map((r) => (
                <TableRow key={r.code}>
                  <TableCell>
                    <a href={`/rooms/${r.code}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">{r.name}</a>
                    <span className="ml-2 font-mono text-xs text-muted-foreground">{r.code}</span>
                    {r.by_tasks ? <Badge variant="secondary" className="ml-2">за задания</Badge>
                      : r.is_private && <Badge variant="outline" className="ml-2">закрытая</Badge>}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{r.owner_name}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.members_count}</TableCell>
                  <TableCell>
                    {r.reports ? (
                      <div className="flex flex-col gap-1">
                        <Badge variant="destructive" className="w-fit">{r.reports}</Badge>
                        {r.reasons.length > 0 && <span className="text-xs text-muted-foreground">{r.reasons.join(', ')}</span>}
                      </div>
                    ) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {r.by_tasks && <Button size="sm" variant="ghost" disabled={busy === r.code} onClick={() => setDialog({ open: true, room: r })}>Изменить</Button>}
                      {r.reports > 0 && <Button size="sm" variant="ghost" disabled={busy === r.code} onClick={() => dismiss(r)}>Всё в порядке</Button>}
                      <Button size="sm" variant="outline" className="text-destructive" disabled={busy === r.code} onClick={() => remove(r)}>Удалить</Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {data && data.length === 0 && (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Комнат нет</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
