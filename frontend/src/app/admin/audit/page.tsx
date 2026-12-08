'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, AuditEntry } from '@/components/admin/api';
import PageHeader from '@/components/admin/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const ACTIONS: Record<string, { label: string; variant: 'success' | 'secondary' | 'warning' | 'destructive' | 'outline' }> = {
  create: { label: 'создание', variant: 'success' },
  update: { label: 'правка', variant: 'secondary' },
  result: { label: 'результат', variant: 'outline' },
  merge: { label: 'слияние', variant: 'warning' },
  role: { label: 'роль', variant: 'destructive' },
  import: { label: 'импорт', variant: 'success' },
};
const ENTITIES: Record<string, string> = { tournament: 'Турнир', draw: 'Сетка', match: 'Матч', player: 'Игрок', user: 'Пользователь', daily_match: 'Матч Daily', image: 'Картинка' };
const FIELDS: Record<string, string> = {
  name: 'название', name_en: 'имя EN', name_ru: 'имя RU', country: 'страна', photo_url: 'фото', status: 'статус',
  player1_id: 'игрок 1', player2_id: 'игрок 2', winner_id: 'победитель', score: 'счёт', seed1: 'посев 1', seed2: 'посев 2',
  locked: 'ручная правка', created: 'добавлено', updated: 'дополнено', unchanged: 'без изменений', total: 'всего', picks_close_at: 'прогнозы до', draw_size: 'сетка', role: 'роль', winner: 'победитель', player1: 'игрок 1', player2: 'игрок 2', start_time: 'время', round: 'раунд', hidden: 'удалён', source: 'источник',
};

function fmt(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'да' : 'нет';
  return String(v);
}

function Changes({ before, after }: { before: AuditEntry['before']; after: AuditEntry['after'] }) {
  if (!after) return null;
  const keys = Object.keys(after).filter((k) => k !== 'id' && JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after[k] ?? null));
  if (!keys.length) return <span className="text-muted-foreground">без изменений</span>;
  return (
    <div className="grid gap-0.5">
      {keys.slice(0, 6).map((k) => (
        <div key={k} className="text-xs">
          <span className="text-muted-foreground">{FIELDS[k] || k}: </span>
          {before && <><span className="text-muted-foreground line-through">{fmt(before[k])}</span> → </>}
          <span>{fmt(after[k])}</span>
        </div>
      ))}
      {keys.length > 6 && <span className="text-xs text-muted-foreground">и ещё {keys.length - 6}</span>}
    </div>
  );
}

export default function AuditPage() {
  const [entity, setEntity] = useState('all');
  const [rows, setRows] = useState<AuditEntry[] | null>(null);

  useEffect(() => {
    api<AuditEntry[]>(`/audit?limit=300${entity !== 'all' ? `&entity=${entity}` : ''}`)
      .then(setRows)
      .catch((e) => toast.error(e.message));
  }, [entity]);

  return (
    <>
      <PageHeader title="Журнал правок" description="Все изменения, сделанные в админке.">
        <Select value={entity} onValueChange={setEntity}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все объекты</SelectItem>
            {Object.entries(ENTITIES).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
      </PageHeader>
      <Card>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-40">Когда</TableHead>
              <TableHead className="w-28">Действие</TableHead>
              <TableHead className="w-36">Объект</TableHead>
              <TableHead>Что изменилось</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows?.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {new Date(r.created_at).toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </TableCell>
                <TableCell><Badge variant={ACTIONS[r.action]?.variant || 'outline'}>{ACTIONS[r.action]?.label || r.action}</Badge></TableCell>
                <TableCell className="whitespace-nowrap">{ENTITIES[r.entity] || r.entity} <span className="text-muted-foreground">#{r.entity_id}</span></TableCell>
                <TableCell><Changes before={r.before} after={r.after} /></TableCell>
              </TableRow>
            ))}
            {rows && rows.length === 0 && (
              <TableRow><TableCell colSpan={4} className="py-10 text-center text-muted-foreground">Пока пусто</TableCell></TableRow>
            )}
            {rows === null && (
              <TableRow><TableCell colSpan={4} className="py-10 text-center text-muted-foreground">Загрузка…</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
