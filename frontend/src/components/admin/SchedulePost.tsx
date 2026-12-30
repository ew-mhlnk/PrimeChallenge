'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Bell, BellOff, Copy, RotateCcw } from 'lucide-react';
import { api, SchedulePostData } from '@/components/admin/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';

type Missing = SchedulePostData['missing'][number];

function TermRow({ item, onSaved }: { item: Missing; onSaved: () => Promise<void> }) {
  const [ru, setRu] = useState(item.ru);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/schedule/terms', { method: 'PUT', body: { en: item.en, ru } });
      await onSaved();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="grid gap-1.5">
      <label htmlFor={`term-${item.en}`} className="break-words text-sm text-muted-foreground">
        {item.en}{item.kind === 'court' && ' (корт)'}
      </label>
      <div className="flex gap-2">
        <Input id={`term-${item.en}`} value={ru} onChange={(e) => setRu(e.target.value)} placeholder="По-русски" maxLength={120} />
        <Button type="submit" variant="outline" disabled={busy || !ru.trim()}>Сохранить</Button>
      </div>
    </form>
  );
}

/** Готовый пост дня: можно поправить текст перед копированием и дописать русские имена, они запомнятся. */
export function SchedulePostSheet({ day, title, tournamentId, onClose }: {
  day: string | null; title: string; tournamentId: string; onClose: () => void;
}) {
  const [data, setData] = useState<SchedulePostData | null>(null);
  const [text, setText] = useState('');
  const [failed, setFailed] = useState<string | null>(null);

  const query = `/schedule/post?day=${day}${tournamentId === 'all' ? '' : `&tournament_id=${tournamentId}`}`;
  useEffect(() => {
    if (!day) return;
    let alive = true;
    setData(null);
    setFailed(null);
    api<SchedulePostData>(query)
      .then((d) => { if (alive) { setData(d); setText(d.text); } })
      .catch((e: Error) => { if (alive) setFailed(e.message); });
    return () => { alive = false; };
  }, [day, query]);

  const refresh = async () => {
    const d = await api<SchedulePostData>(query);
    // Текст уже правили руками: не затираем, новые имена подставит кнопка «Собрать заново»
    setText((now) => (now === data?.text ? d.text : now));
    setData(d);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Пост скопирован');
    } catch {
      toast.error('Браузер не дал скопировать. Выдели текст и скопируй вручную');
    }
  };

  return (
    <Sheet open={!!day} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Пост на {title}</SheetTitle>
          <SheetDescription>Время московское. Текст можно поправить перед копированием.</SheetDescription>
        </SheetHeader>
        {failed && <p role="alert" className="text-sm text-destructive">{failed}</p>}
        {!data && !failed && <p className="text-sm text-muted-foreground">Собираю пост…</p>}
        {data && !data.text && <p className="text-sm text-muted-foreground">На этот день матчей нет.</p>}
        {data && data.text && (
          <div className="grid gap-4">
            <Textarea aria-label="Текст поста" value={text} onChange={(e) => setText(e.target.value)} className="min-h-[50vh] text-base leading-6 md:text-sm md:leading-6" />
            <div className="flex flex-wrap gap-2">
              <Button onClick={copy}><Copy /> Скопировать</Button>
              {text !== data.text && (
                <Button variant="outline" onClick={() => setText(data.text)}><RotateCcw /> Собрать заново</Button>
              )}
            </div>
            {data.missing.length > 0 && (
              <section className="grid gap-3 border-t pt-4">
                <div>
                  <h3 className="font-medium">Нужно по-русски: {data.missing.length}</h3>
                  <p className="text-sm text-muted-foreground">Сохранённое имя запомнится и для следующих постов.</p>
                </div>
                {data.missing.map((m) => <TermRow key={m.en} item={m} onSaved={refresh} />)}
              </section>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Уведомления в бот. Каждый админ включает их себе сам. */
export function ScheduleNotifyButton() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ on: boolean }>('/schedule/notify').then((d) => setOn(d.on)).catch(() => {});
  }, []);
  const toggle = async () => {
    setBusy(true);
    try {
      const d = await api<{ on: boolean }>('/schedule/notify', { method: 'PUT', body: { on: !on } });
      setOn(d.on);
      toast.success(d.on ? 'Включено, бот прислал тебе сообщение' : 'Бот больше не пишет о расписании');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" size="sm" onClick={toggle} disabled={busy || on === null} aria-pressed={!!on}>
      {on ? <Bell /> : <BellOff />} {on ? 'Бот пишет мне' : 'Писать мне в бот'}
    </Button>
  );
}
