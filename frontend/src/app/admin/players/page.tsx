'use client';

import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, Player } from '@/components/admin/api';
import { Button, Card, Input } from '@/components/admin/ui';

function PlayerRow({ p, onChanged }: { p: Player; onChanged: () => void }) {
  const [form, setForm] = useState({ name_en: p.name_en, name_ru: p.name_ru || '', country: p.country || '', photo_url: p.photo_url || '' });
  const [mergeId, setMergeId] = useState('');
  const dirty =
    form.name_en !== p.name_en || form.name_ru !== (p.name_ru || '') || form.country !== (p.country || '') || form.photo_url !== (p.photo_url || '');

  const save = async () => {
    try {
      await api(`/players/${p.id}`, {
        method: 'PATCH',
        body: { name_en: form.name_en, name_ru: form.name_ru || null, country: form.country || null, photo_url: form.photo_url || null },
      });
      toast.success('Сохранено');
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const merge = async () => {
    if (!mergeId) return;
    if (!confirm(`Перенести всё с игрока #${p.id} на #${mergeId} и удалить #${p.id}?`)) return;
    try {
      await api(`/players/${p.id}/merge-into/${mergeId}`, { method: 'POST' });
      toast.success('Объединено');
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Card className="grid grid-cols-2 md:grid-cols-[50px_1fr_1fr_110px_1fr_auto] gap-2 items-center !p-3">
      <span className="text-gray-500 text-xs">#{p.id}</span>
      <Input value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} placeholder="Имя EN" />
      <Input value={form.name_ru} onChange={(e) => setForm({ ...form, name_ru: e.target.value })} placeholder="Имя RU" className={form.name_ru ? '' : '!border-amber-400/60'} />
      <Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} placeholder="Страна" />
      <Input value={form.photo_url} onChange={(e) => setForm({ ...form, photo_url: e.target.value })} placeholder="Фото (URL)" />
      <div className="flex gap-1 col-span-2 md:col-span-1 justify-end">
        <Button disabled={!dirty} onClick={save}>Сохранить</Button>
        <input
          className="bg-[#2c2c2e] border border-white/10 rounded-lg px-2 py-2 text-sm w-16"
          placeholder="в #"
          title="Дубль: перенести всё на игрока с этим ID"
          value={mergeId}
          onChange={(e) => setMergeId(e.target.value.replace(/\D/g, ''))}
        />
        <Button variant="danger" disabled={!mergeId} onClick={merge} title="Объединить дубль">⇢</Button>
      </div>
    </Card>
  );
}

export default function PlayersPage() {
  const [q, setQ] = useState('');
  const [missingRu, setMissingRu] = useState(false);
  const [data, setData] = useState<{ total: number; items: Player[] } | null>(null);
  const [newName, setNewName] = useState('');

  const load = useCallback(() => {
    api<{ total: number; items: Player[] }>(`/players?limit=100&q=${encodeURIComponent(q)}&missing_ru=${missingRu}`)
      .then(setData)
      .catch((e) => toast.error(e.message));
  }, [q, missingRu]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const create = async () => {
    try {
      await api('/players', { method: 'POST', body: { name_en: newName.trim() } });
      setNewName('');
      toast.success('Игрок добавлен');
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Игроки</h1>
        {data && <span className="text-gray-500 text-sm">{data.total}</span>}
      </div>
      <div className="flex flex-wrap gap-3 items-center">
        <Input className="!w-64" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по имени" />
        <label className="flex items-center gap-2 text-sm text-gray-400">
          <input type="checkbox" checked={missingRu} onChange={(e) => setMissingRu(e.target.checked)} />
          Без русского имени
        </label>
        <div className="flex gap-2 ml-auto">
          <Input className="!w-56" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Новый игрок (имя EN)" />
          <Button disabled={!newName.trim()} onClick={create}>Добавить</Button>
        </div>
      </div>
      <p className="text-xs text-gray-500">
        Дубль (один человек под двумя записями): впиши в поле «в #» ID правильной записи и нажми ⇢. Все сетки и прогнозы перейдут на неё.
      </p>
      <div className="flex flex-col gap-2">
        {data?.items.map((p) => <PlayerRow key={`${p.id}-${p.name_en}-${p.name_ru}`} p={p} onChanged={load} />)}
        {data && data.items.length === 0 && <p className="text-gray-400 text-sm">Никого не нашлось</p>}
      </div>
    </div>
  );
}
