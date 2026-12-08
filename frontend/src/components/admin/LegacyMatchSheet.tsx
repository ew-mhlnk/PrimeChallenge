'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { api, LegacyDraw } from './api';
import { Field } from './Field';

export type LegacySel = { round: string; position: number; player1: string; player2: string; winner: string; score: string };

// Правка матча архивной сетки: игроки (текстом, как в таблице), победитель и счёт.
export default function LegacyMatchSheet({ tid, sel, onClose, onSaved }: {
  tid: number;
  sel: LegacySel | null;
  onClose: () => void;
  onSaved: (d: LegacyDraw) => void;
}) {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [winner, setWinner] = useState(0);
  const [score, setScore] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!sel) return;
    setP1(sel.player1);
    setP2(sel.player2);
    setScore(sel.score);
    const w = sel.winner.trim().toLowerCase();
    setWinner(w && w === sel.player1.trim().toLowerCase() ? 1 : w && w === sel.player2.trim().toLowerCase() ? 2 : 0);
  }, [sel]);

  if (!sel) return null;

  const save = async () => {
    setBusy(true);
    try {
      const d = await api<LegacyDraw>(`/tournaments/${tid}/legacy-draw/${sel.round}/${sel.position}`, {
        method: 'PATCH', body: { player1: p1, player2: p2, winner, score },
      });
      toast.success('Сохранено, очки пересчитаны');
      onSaved(d);
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const side = (n: 1 | 2, name: string) => (
    <button
      type="button"
      disabled={!name.trim()}
      onClick={() => setWinner(winner === n ? 0 : n)}
      className={cn(
        'flex h-11 items-center justify-between gap-2 rounded-md border px-3 text-left text-sm transition-colors disabled:opacity-40',
        winner === n ? 'border-success bg-success/10 font-medium' : 'hover:bg-muted',
      )}
    >
      <span className="truncate">{name.trim() || '—'}</span>
      {winner === n && <Check className="h-4 w-4 text-success" />}
    </button>
  );

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{sel.round} · матч {sel.position}</SheetTitle>
          <SheetDescription>
            Победитель сам пройдёт в следующий круг, победитель финала станет чемпионом. Очки участников пересчитаются.
          </SheetDescription>
        </SheetHeader>
        <div className="mt-6 grid gap-5">
          <div className="grid gap-2">
            <p className="text-xs text-muted-foreground">Победитель (нажми ещё раз, чтобы снять)</p>
            <div className="grid grid-cols-2 gap-2">{side(1, p1)}{side(2, p2)}</div>
          </div>
          <Field label="Счёт" hint="Сеты через пробел"><Input value={score} onChange={(e) => setScore(e.target.value)} placeholder="6-4 3-6 7-6(5)" /></Field>
          <Field label="Игрок 1" hint="Имя как в таблице"><Input value={p1} onChange={(e) => setP1(e.target.value)} /></Field>
          <Field label="Игрок 2"><Input value={p2} onChange={(e) => setP2(e.target.value)} /></Field>
          <Button disabled={busy} onClick={save}>Сохранить</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
