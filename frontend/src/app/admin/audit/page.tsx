'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, AuditEntry } from '@/components/admin/api';
import { Card, Select } from '@/components/admin/ui';

const ACTIONS: Record<string, string> = {
  create: 'создание',
  update: 'правка',
  result: 'результат',
  merge: 'слияние',
  role: 'роль',
};
const ENTITIES: Record<string, string> = {
  tournament: 'турнир',
  draw: 'сетка',
  match: 'матч',
  player: 'игрок',
  user: 'пользователь',
};

function diff(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string {
  if (!after) return '';
  const keys = Object.keys(after).filter((k) => JSON.stringify(before?.[k]) !== JSON.stringify(after[k]));
  return keys.map((k) => `${k}: ${before ? `${JSON.stringify(before[k] ?? null)} → ` : ''}${JSON.stringify(after[k] ?? null)}`).join(', ');
}

export default function AuditPage() {
  const [entity, setEntity] = useState('');
  const [rows, setRows] = useState<AuditEntry[] | null>(null);

  useEffect(() => {
    api<AuditEntry[]>(`/audit?limit=200${entity ? `&entity=${entity}` : ''}`)
      .then(setRows)
      .catch((e) => toast.error(e.message));
  }, [entity]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Журнал правок</h1>
        <Select className="!w-48 ml-auto" value={entity} onChange={(e) => setEntity(e.target.value)}>
          <option value="">Всё</option>
          {Object.entries(ENTITIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      </div>
      {rows === null ? (
        <p className="text-gray-400">Загрузка…</p>
      ) : rows.length === 0 ? (
        <Card><p className="text-gray-400 text-sm">Пока пусто</p></Card>
      ) : (
        <div className="flex flex-col gap-1.5">
          {rows.map((r) => (
            <Card key={r.id} className="!p-3 text-sm flex flex-col md:flex-row md:items-center gap-1 md:gap-4">
              <span className="text-gray-500 text-xs whitespace-nowrap">{new Date(r.created_at).toLocaleString('ru-RU')}</span>
              <span className="whitespace-nowrap">
                {ACTIONS[r.action] || r.action} · {ENTITIES[r.entity] || r.entity} #{r.entity_id}
              </span>
              <span className="text-gray-400 text-xs break-all">{diff(r.before, r.after)}</span>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
