'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { RotateCcw, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { api, DrawPostsState, DrawPostState } from './api';
import { Field, formatDateTime } from './Field';
import { useCached } from './useCached';

function DrawPostsForm({ data, onSaved }: { data: DrawPostsState; onSaved: (d: DrawPostsState) => void }) {
  const [on, setOn] = useState(data.on);
  const [channel, setChannel] = useState(data.channel || '');
  const [template, setTemplate] = useState(data.template);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const d = await api<DrawPostsState>('/draw-posts', { method: 'PUT', body: { on, channel, template } });
      onSaved(d);
      toast.success('Сохранено');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="grid gap-5">
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={on} onCheckedChange={(v) => setOn(v === true)} />
        Присылать мне в бота новые сетки на проверку
      </label>
      <Field label="Канал" hint={data.channel_title && channel === data.channel ? `Подключён: ${data.channel_title}`
        : `Сначала добавь бота${data.bot ? ` @${data.bot}` : ''} в администраторы канала с правом публиковать.`}>
        <Input aria-label="Канал" value={channel} onChange={(e) => setChannel(e.target.value)} placeholder="https://t.me/имя_канала" maxLength={200} />
      </Field>
      <div className="grid gap-2">
        <Field label="Текст поста" hint={`Подставятся сами: ${data.fields.map((f) => `{${f}}`).join(', ')}`}>
          <Textarea aria-label="Текст поста" value={template} onChange={(e) => setTemplate(e.target.value)} maxLength={800} className="min-h-56 text-base leading-6 md:text-sm md:leading-6" />
        </Field>
        {template !== data.default_template && (
          <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => setTemplate(data.default_template)}>
            <RotateCcw /> Вернуть исходный текст
          </Button>
        )}
      </div>
      <Button type="submit" disabled={busy} className="justify-self-start">Сохранить</Button>
      <p className="border-t pt-4 text-sm text-muted-foreground">
        Вышла основная сетка, бот присылает тебе картинку с текстом. В канал пост уходит, только когда ты нажмёшь под ним «Опубликовать».
        {data.sheet ? ' Сетка записывается в Google-таблицу, лист «Сетки RUS».' : ' Чтобы сетка попадала и в Google-таблицу, подключи её в разделе «Расписание».'}
      </p>
    </form>
  );
}

/** Канал, текст и уведомления. Ссылка из бота (?channel=1) открывает настройки сразу. */
export function DrawPostsButton() {
  const { data, setData } = useCached<DrawPostsState>('/draw-posts');
  const [open, setOpen] = useState(useSearchParams().get('channel') === '1');
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} disabled={!data}><Send /> Сетки в канал</Button>
      <Sheet open={open && !!data} onOpenChange={setOpen}>
        <SheetContent className="sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Сетки в Telegram-канал</SheetTitle>
            <SheetDescription>Канал и текст общие для всех админов, сообщения каждый включает себе сам.</SheetDescription>
          </SheetHeader>
          {data && <DrawPostsForm key={`${data.on}|${data.channel}|${data.template}`} data={data} onSaved={setData} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

const postStatus = (d: DrawPostState) => {
  if (d.state === 'published') return `Пост с сеткой опубликован${d.published_at ? ` ${formatDateTime(d.published_at)}` : ''}`;
  if (d.state === 'skipped') return 'Пост с сеткой решили не публиковать';
  if (d.state === 'sent') return `Пост с сеткой ждёт проверки в боте${d.sent_at ? ` с ${formatDateTime(d.sent_at)}` : ''}`;
  return 'Пост с сеткой ещё не отправлялся';
};

/** Пост одного турнира: что с ним сейчас и «прислать заново», например после правки имён. */
export function DrawPostRow({ tid }: { tid: number }) {
  const { data, setData } = useCached<DrawPostState>(`/tournaments/${tid}/draw-post`);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const send = async () => {
    setBusy(true);
    try {
      setData(await api<DrawPostState>(`/tournaments/${tid}/draw-post`, { method: 'POST' }));
      toast.success('Пост у тебя в боте');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      <div className="min-w-0">
        <p>{postStatus(data)}</p>
        {data.state === 'new' && data.error && <p className="break-words text-warning">{data.error}</p>}
        {data.sheet_error && <p className="break-words text-warning">Таблица: {data.sheet_error}</p>}
      </div>
      <Button variant="outline" onClick={send} disabled={busy}><Send /> {busy ? 'Отправляю…' : 'Прислать пост в бота'}</Button>
    </div>
  );
}
