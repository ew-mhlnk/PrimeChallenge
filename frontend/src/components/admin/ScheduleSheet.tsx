'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, RefreshCw, Table2 } from 'lucide-react';
import { api, ScheduleSheetState } from '@/components/admin/api';
import { Field, formatDateTime } from '@/components/admin/Field';
import { useCached } from '@/components/admin/useCached';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';

const COLORS = [
  { hex: '#FFF2A8', text: 'Жёлтая ячейка: её поправили руками, сервер это не затирает.' },
  { hex: '#FFB366', text: 'Оранжевая: после правки изменилось и расписание. Новое значение написано в заметке к ячейке.' },
  { hex: '#D9C2F0', text: 'Сиреневая: игрока нет на листе Players. Добавь его туда, и имя подставится само.' },
];

function SheetForm({ data, onSaved }: { data: ScheduleSheetState; onSaved: (d: ScheduleSheetState) => void }) {
  const [url, setUrl] = useState(data.url || '');
  const [tab, setTab] = useState(data.tab);
  const [busy, setBusy] = useState(false);

  const send = async (path: string, method: string, body?: object) => {
    setBusy(true);
    try {
      const d = await api<ScheduleSheetState>(path, { method, body });
      onSaved(d);
      if (d.error) toast.error('Записать не получилось');
      else toast.success(d.enabled ? 'Таблица заполнена' : 'Выключено');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = (enabled: boolean) => send('/schedule/sheet', 'PUT', { url: url.trim(), tab: tab.trim(), enabled });
  const edited = url.trim() !== (data.url || '') || tab.trim() !== data.tab;

  return (
    <div className="grid gap-6">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save(true); }}>
        <Field label="Ссылка на таблицу">
          <Input type="url" aria-label="Ссылка на таблицу" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" required />
        </Field>
        <Field label="Лист" hint="Название вкладки внизу таблицы. Имена берутся с листа Players.">
          <Input aria-label="Лист" value={tab} onChange={(e) => setTab(e.target.value)} maxLength={100} required />
        </Field>
        <div className="flex flex-wrap gap-2">
          {(!data.enabled || edited) && (
            <Button type="submit" disabled={busy || !url.trim() || !tab.trim()}>{data.enabled ? 'Сохранить' : 'Включить'}</Button>
          )}
          {data.enabled && !edited && (
            <Button type="button" onClick={() => send('/schedule/sheet/sync', 'POST')} disabled={busy}>
              <RefreshCw className={busy ? 'animate-spin' : ''} /> Обновить сейчас
            </Button>
          )}
          {data.enabled && <Button type="button" variant="outline" onClick={() => save(false)} disabled={busy}>Выключить</Button>}
          {data.url && (
            <Button asChild variant="outline"><a href={data.url} target="_blank" rel="noreferrer">Открыть таблицу</a></Button>
          )}
        </div>
      </form>

      {data.error && (
        <div role="alert" className="flex gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div className="min-w-0">
            <p>{data.error}</p>
            {data.email && <p className="mt-1 break-all text-muted-foreground">Почта сервера: {data.email}</p>}
          </div>
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        {data.enabled ? 'Включено, сверяется каждые 2 минуты.' : 'Выключено, сервер в таблицу не пишет.'}
        {data.synced_at && ` Последний раз: ${formatDateTime(data.synced_at)}.`}
      </p>

      {data.missing.length > 0 && (
        <section className="grid gap-1 border-t pt-4 text-sm">
          <h3 className="font-medium">Нет на листе Players: {data.missing.length}</h3>
          <p className="break-words text-muted-foreground">{data.missing.join(', ')}</p>
        </section>
      )}

      <section className="grid gap-3 border-t pt-4 text-sm">
        <h3 className="font-medium">Как это работает</h3>
        <p className="text-muted-foreground">
          Сервер пишет матчи с сегодняшнего дня. Прошлые дни, свои строки и «Комментатора» он не меняет. Чтобы вернуть значение из расписания, очисти ячейку.
        </p>
        <ul className="grid gap-2">
          {COLORS.map((c) => (
            <li key={c.hex} className="flex gap-3">
              <span aria-hidden className="mt-0.5 h-4 w-4 shrink-0 rounded" style={{ backgroundColor: c.hex }} />
              <span className="text-muted-foreground">{c.text}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function ScheduleSheetButton() {
  const { data, setData } = useCached<ScheduleSheetState>('/schedule/sheet');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} disabled={!data}>
        {data?.enabled && data.error ? <AlertTriangle className="text-warning" /> : <Table2 />} Google-таблица
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Расписание в Google-таблице</SheetTitle>
            <SheetDescription>Сервер сам заполняет лист и следит за изменениями.</SheetDescription>
          </SheetHeader>
          {data && <SheetForm key={`${data.url}|${data.tab}`} data={data} onSaved={setData} />}
        </SheetContent>
      </Sheet>
    </>
  );
}
