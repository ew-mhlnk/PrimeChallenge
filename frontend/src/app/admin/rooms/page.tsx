'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import PageHeader from '@/components/admin/PageHeader';
import { api } from '@/components/admin/api';
import { useCached } from '@/components/admin/useCached';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type AdminRoom = {
  code: string; name: string; owner_name: string; members_count: number; is_private: boolean;
  reports: number; reasons: string[]; created_at: string | null;
};

export default function AdminRoomsPage() {
  const [q, setQ] = useState('');
  const path = `/rooms${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`;
  const { data, reload } = useCached<AdminRoom[]>(path);
  const [busy, setBusy] = useState('');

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
      <PageHeader title="Комнаты" description="Комнаты с жалобами наверху. Если всё в порядке — сними жалобы, если нет — удали комнату." />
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
                    {r.is_private && <Badge variant="outline" className="ml-2">закрытая</Badge>}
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
