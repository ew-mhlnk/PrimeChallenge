'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api, Tournament } from './api';
import { dropCache, readCache, writeCache } from './useCached';

// Удаление навсегда: сетка, прогнозы участников, очки и таблица лидеров по турниру.
// Если прогнозов ещё нет — достаточно подтвердить кнопкой. Если люди уже играли — нужно вписать название.
export default function DeleteTournament({ t }: { t: Tournament }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const strict = (t.pickers ?? 1) > 0; // пока не знаем — спрашиваем строго
  const back = t.bracket_mode === 'legacy' ? '/admin/tournaments?tab=archive' : '/admin/tournaments';

  const remove = async () => {
    setBusy(true);
    try {
      const r = await api<{ removed: Record<string, number> }>(`/tournaments/${t.id}`, { method: 'DELETE' });
      const picks = (r.removed.bracket_picks || 0) + (r.removed.user_picks || 0);
      const list = readCache<Tournament[]>('/tournaments');
      if (list) writeCache('/tournaments', list.filter((x) => x.id !== t.id));
      // Сохранённые результаты проверок архива могли ссылаться на этот турнир
      dropCache('/ui/legacy-gaps');
      dropCache('/ui/legacy-sync');
      dropCache(`/tournaments/${t.id}`);
      toast.success(`Турнир удалён${picks ? `, прогнозов: ${picks}` : ''}`);
      router.push(back);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-base">Удалить турнир</CardTitle>
        <CardDescription>
          Удалится из базы вместе с сеткой, прогнозами участников и очками за него. Вернуть будет нельзя.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {open ? (
          <>
            {strict ? (
              <>
                <p className="text-sm">
                  По турниру уже есть прогнозы ({t.pickers} чел.), они тоже удалятся. Впиши название, чтобы подтвердить: <b>{t.name}</b>
                </p>
                <Input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t.name} />
              </>
            ) : (
              <p className="text-sm">Прогнозов по турниру нет. Удалить «{t.name}»? Другие турниры не затрагиваются.</p>
            )}
            <div className="flex gap-2">
              <Button variant="destructive" disabled={busy || (strict && typed.trim() !== t.name.trim())} onClick={remove}>
                <Trash2 /> Удалить навсегда
              </Button>
              <Button variant="ghost" onClick={() => { setOpen(false); setTyped(''); }}>Отмена</Button>
            </div>
          </>
        ) : (
          <Button variant="outline" className="w-fit text-destructive" onClick={() => setOpen(true)}>
            <Trash2 /> Удалить турнир
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
