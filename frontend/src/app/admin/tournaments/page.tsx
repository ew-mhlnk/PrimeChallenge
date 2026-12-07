'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, STATUS_LABELS, Tournament } from '@/components/admin/api';
import { Button, Card, Field, Input, Select, fromLocalInput } from '@/components/admin/ui';

const EMPTY = { name: '', dates: '', type: '', tag: '', surface: '', month: '', image_url: '', picks_close_at: '', draw_size: '64' };

export default function TournamentsPage() {
  const [items, setItems] = useState<Tournament[] | null>(null);
  const [showLegacy, setShowLegacy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api<Tournament[]>('/tournaments').then(setItems).catch((e) => toast.error(e.message));
  }, []);
  useEffect(load, [load]);

  const create = async () => {
    setSaving(true);
    try {
      const t = await api<Tournament>('/tournaments', {
        method: 'POST',
        body: {
          name: form.name,
          dates: form.dates || null,
          type: form.type || null,
          tag: form.tag || null,
          surface: form.surface || null,
          month: form.month || null,
          image_url: form.image_url || null,
          picks_close_at: fromLocalInput(form.picks_close_at),
          draw_size: form.draw_size ? Number(form.draw_size) : null,
        },
      });
      toast.success('Турнир создан');
      window.location.href = `/admin/tournaments/${t.id}`;
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const visible = (items || []).filter((t) => showLegacy || t.bracket_mode === 'v2');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Турниры</h1>
        <label className="flex items-center gap-2 text-sm text-gray-400 ml-auto">
          <input type="checkbox" checked={showLegacy} onChange={(e) => setShowLegacy(e.target.checked)} />
          Показать старые (из таблицы)
        </label>
        <Button onClick={() => setCreating(!creating)}>{creating ? 'Отмена' : '+ Новый турнир'}</Button>
      </div>

      {creating && (
        <Card>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <Field label="Название *"><Input value={form.name} onChange={set('name')} placeholder="Australian Open" /></Field>
            <Field label="Даты"><Input value={form.dates} onChange={set('dates')} placeholder="12–26 января" /></Field>
            <Field label="Размер сетки">
              <Select value={form.draw_size} onChange={set('draw_size')}>
                {['128', '64', '32', '16', '8'].map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
            <Field label="Категория"><Input value={form.type} onChange={set('type')} placeholder="ATP 1000 / Grand Slam" /></Field>
            <Field label="Тег"><Input value={form.tag} onChange={set('tag')} placeholder="ATP / WTA / ТБШ" /></Field>
            <Field label="Покрытие"><Input value={form.surface} onChange={set('surface')} placeholder="Хард" /></Field>
            <Field label="Месяц"><Input value={form.month} onChange={set('month')} placeholder="Январь" /></Field>
            <Field label="Прогнозы закрываются"><Input type="datetime-local" value={form.picks_close_at} onChange={set('picks_close_at')} /></Field>
            <Field label="Картинка (URL)"><Input value={form.image_url} onChange={set('image_url')} /></Field>
          </div>
          <div className="mt-4 flex justify-end">
            <Button disabled={!form.name || saving} onClick={create}>Создать</Button>
          </div>
        </Card>
      )}

      {items === null ? (
        <p className="text-gray-400">Загрузка…</p>
      ) : visible.length === 0 ? (
        <Card><p className="text-gray-400 text-sm">Новых турниров пока нет. Нажми «Новый турнир».</p></Card>
      ) : (
        <div className="grid gap-2">
          {visible.map((t) => (
            <Link key={t.id} href={`/admin/tournaments/${t.id}`}>
              <Card className="hover:border-white/30 transition-colors flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-gray-500 text-sm w-10">#{t.id}</span>
                <span className="font-medium">{t.name}</span>
                <span className="text-gray-400 text-sm">{t.dates}</span>
                <span className="text-gray-400 text-sm">{t.tag}</span>
                <span className="ml-auto text-xs px-2 py-1 rounded bg-white/10">
                  {t.bracket_mode === 'legacy' ? 'таблица' : STATUS_LABELS[t.status || 'PLANNED']}
                </span>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
