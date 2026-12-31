'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowRight, Check, RefreshCw } from 'lucide-react';
import { api, PlayerSheetItem, PlayerSheetOption, PlayersSheetCheckData } from '@/components/admin/api';
import { useCached } from '@/components/admin/useCached';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const PATH = '/players/sheet-check';
type Pick = { id: number; name_ru: string; country: string | null };
const pick = (item: PlayerSheetItem, o: PlayerSheetOption): Pick => ({ id: item.id, name_ru: o.name_ru, country: o.country });

function Row({ item, busy, onPick }: { item: PlayerSheetItem; busy: boolean; onPick: (p: Pick) => void }) {
  return (
    <div className="grid gap-2 px-4 py-2.5 text-sm sm:grid-cols-2 sm:items-center">
      <div className="min-w-0 break-words">
        <span className="font-medium">{item.name_en}</span>{' '}
        <span className="text-muted-foreground">{item.country} {item.name_ru || 'без русского имени'}</span>
      </div>
      <div className="grid min-w-0 gap-2">
        {item.options.map((o) => (
          <div key={`${o.en}|${o.name_ru}`} className="flex items-center gap-3">
            <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 break-words">
              {o.country !== item.country && `${o.country} `}{o.name_ru}{' '}
              {o.en !== item.name_en && <span className="text-muted-foreground">{o.en}</span>}
            </span>
            <Button size="sm" variant="outline" className="ml-auto" disabled={busy} onClick={() => onPick(pick(item, o))}
              aria-label={`Записать ${o.name_ru} для ${item.name_en}`}>
              Записать
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Чем справочник отличается от листа Players. Лист главнее, но пишем в базу только по кнопке. */
export default function PlayersSheetCheck({ onSaved }: { onSaved: () => void }) {
  const { data, reload } = useCached<PlayersSheetCheckData>(PATH);
  const [busy, setBusy] = useState(false);

  const save = async (items: Pick[]) => {
    setBusy(true);
    try {
      const r = await api<{ updated: number; skipped: number }>(PATH, { method: 'POST', body: { items } });
      if (r.updated) toast.success(`Исправлено: ${r.updated}`);
      if (r.skipped) toast.error(`Лист успел измениться, пропущено: ${r.skipped}`);
      reload();
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Card className="p-6 text-sm text-muted-foreground">Сверяю с листом Players…</Card>;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-64 text-sm text-muted-foreground">
          Совпадает {data.same} из {data.total}.{' '}
          {data.live
            ? 'Лист прочитан сейчас.'
            : 'Сверено с копией листа от 31 декабря 2026. Чтобы читать сам лист, сохрани ссылку в «Расписание» → «Google-таблица».'}
        </p>
        <Button variant="outline" size="sm" disabled={busy} onClick={reload}><RefreshCw /> Сверить ещё раз</Button>
      </div>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold">Отличаются от листа: {data.fix.length}</h2>
          {data.fix.length > 0 && (
            <Button size="sm" className="ml-auto" disabled={busy} onClick={() => save(data.fix.map((i) => pick(i, i.options[0])))}>
              <Check /> Исправить все
            </Button>
          )}
        </div>
        {data.fix.length > 0 && <Card className="divide-y">{data.fix.map((i) => <Row key={i.id} item={i} busy={busy} onPick={(p) => save([p])} />)}</Card>}
      </section>

      {data.doubt.length > 0 && (
        <section className="grid gap-3">
          <div>
            <h2 className="font-semibold">Похожи, нужно проверить: {data.doubt.length}</h2>
            <p className="text-sm text-muted-foreground">В базе имя сокращено, латиницей записано иначе или игрок стоит на листе дважды.</p>
          </div>
          <Card className="divide-y">{data.doubt.map((i) => <Row key={i.id} item={i} busy={busy} onPick={(p) => save([p])} />)}</Card>
        </section>
      )}

      {data.absent.length > 0 && (
        <section className="grid gap-3">
          <h2 className="font-semibold">Нет на листе: {data.absent.length}</h2>
          <Card className="grid gap-x-6 gap-y-1.5 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {data.absent.map((i) => (
              <div key={i.id} className="min-w-0 break-words">
                {i.name_en} <span className="text-muted-foreground">{i.country} {i.name_ru}</span>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
