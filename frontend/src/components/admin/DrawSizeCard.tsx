'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, Draw, Tournament } from './api';
import { Field } from './Field';

const SIZES = ['128', '64', '32', '16', '8'];

// Поменять размер сетки (например, случайно выбрали 32 вместо 64). Сетка создаётся заново пустой,
// поэтому можно, только пока никто не сделал прогноз.
export default function DrawSizeCard({ t, onChanged }: { t: Tournament; onChanged: (d: Draw) => void }) {
  const [size, setSize] = useState(String(t.draw_size || 64));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = (t.pickers ?? 0) > 0;

  const apply = async () => {
    setBusy(true);
    try {
      const d = await api<Draw>(`/tournaments/${t.id}/draw`, { method: 'POST', body: { draw_size: Number(size) } });
      onChanged(d);
      toast.success(`Сетка пересоздана на ${size} игроков`);
      setConfirm(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Размер сетки</CardTitle>
        <CardDescription>
          Сейчас: {t.draw_size || '—'} игроков. При смене сетка создаётся заново пустой: расставленные игроки и результаты пропадут.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {locked ? (
          <p className="text-sm text-muted-foreground">Менять нельзя: прогнозы уже сделали {t.pickers} чел. Правь игроков в самой сетке.</p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Новый размер">
              <Select value={size} onValueChange={(v) => { setSize(v); setConfirm(false); }}>
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SIZES.map((s) => <SelectItem key={s} value={s}>{s} игроков</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            {confirm ? (
              <>
                <Button variant="destructive" disabled={busy} onClick={apply}>Да, пересоздать на {size}</Button>
                <Button variant="ghost" onClick={() => setConfirm(false)}>Отмена</Button>
              </>
            ) : (
              <Button variant="outline" disabled={size === String(t.draw_size)} onClick={() => setConfirm(true)}>Пересоздать сетку</Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
