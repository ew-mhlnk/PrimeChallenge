'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Plus } from 'lucide-react';
import { api, NewPlayerItem, Player } from '@/components/admin/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const PATH = '/players/from-schedule';
const SOURCE = {
  sheet: 'Имя с листа Players',
  guess: 'На листе Players нет, проверь имя',
};

function Row({ item, onSaved }: { item: NewPlayerItem; onSaved: () => void }) {
  const [ru, setRu] = useState(item.ru);
  const [tour, setTour] = useState<string>(item.tour || '');
  const [busy, setBusy] = useState(false);

  const send = async (path: string, body: object, done: (p: Player) => string) => {
    setBusy(true);
    try {
      toast.success(done(await api<Player>(path, { method: 'POST', body })));
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3 px-4 py-4 text-sm">
      <div className="min-w-0 break-words">
        <span className="font-medium">{item.country} {item.name}</span>
        <p className="text-muted-foreground">{item.where}</p>
      </div>

      {item.similar.length > 0 && (
        <div className="grid gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3">
          <p>Похоже, уже есть в базе. Если это тот же человек, добавлять не нужно:</p>
          {item.similar.map((p) => (
            <div key={p.id} className="flex items-center gap-3">
              <span className="min-w-0 break-words">{p.country} {p.name_en} <span className="text-muted-foreground">{p.name_ru}</span></span>
              <Button size="sm" variant="outline" className="ml-auto" disabled={busy} aria-label={`${item.name} и ${p.name_en} один игрок`}
                onClick={() => send(`${PATH}/link`, { name: item.name, player_id: p.id }, () => `Запомнили: ${item.name} это ${p.name_ru || p.name_en}`)}>
                Тот же игрок
              </Button>
            </div>
          ))}
        </div>
      )}

      <form className="grid gap-2 sm:grid-cols-[1fr_8rem_auto]" onSubmit={(e) => {
        e.preventDefault();
        send(PATH, { name: item.name, ru: ru.trim(), tour: tour || null }, (p) => `${item.player ? 'Записано' : 'Добавлено'}: ${p.name_ru}`);
      }}>
        <Input value={ru} onChange={(e) => setRu(e.target.value)} maxLength={120} required placeholder="Имя и фамилия по-русски" aria-label={`Русское имя: ${item.name}`} />
        <Select value={tour} onValueChange={setTour}>
          <SelectTrigger aria-label={`Тур: ${item.name}`}><SelectValue placeholder="Тур" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ATP">ATP</SelectItem>
            <SelectItem value="WTA">WTA</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit" variant={item.similar.length ? 'outline' : 'default'} disabled={busy || !ru.trim()}>
          {item.player ? 'Записать имя' : <><Plus /> Добавить</>}
        </Button>
      </form>
      <p className="text-muted-foreground">
        {item.source ? SOURCE[item.source] : 'Русского имени не нашли, впиши его'}
        {item.player && `. В базе уже есть как ${item.player.name_en}, без русского имени`}
      </p>
    </div>
  );
}

/** Кто встретился в расписании, но в справочнике его нет. */
export default function PlayersFromSchedule({ items, onSaved }: { items: NewPlayerItem[] | undefined; onSaved: () => void }) {
  if (!items) return <Card className="p-6 text-sm text-muted-foreground">Смотрю расписание…</Card>;
  if (items.length === 0) return <Card className="p-10 text-center text-muted-foreground">Все игроки из расписания уже есть в базе</Card>;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Игроки из расписания за последние две недели и вперёд, без квалификации, турниров 125 и Кубка Дэвиса. Пиши имя полностью: в сетках оно сократится само.
      </p>
      <Card className="divide-y">
        {items.map((i) => <Row key={`${i.name}|${i.ru}`} item={i} onSaved={onSaved} />)}
      </Card>
    </div>
  );
}
