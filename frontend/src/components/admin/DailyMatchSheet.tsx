'use client';

import { useEffect, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { api, DAILY_STATUS, DailyMatch, Player } from './api';
import { Field } from './Field';
import PlayerCombobox from './PlayerCombobox';

type Side = { id: number | null; name: string };

function asPlayer(s: Side): Player | null {
  return s.name ? { id: s.id ?? -1, external_key: null, name_en: s.name, name_ru: null, country: null, photo_url: null } : null;
}

export default function DailyMatchSheet({
  match,
  onClose,
  onSaved,
  onDeleted,
}: {
  match: DailyMatch | null;
  onClose: () => void;
  onSaved: (m: DailyMatch) => void;
  onDeleted: (id: string) => void;
}) {
  const [p1, setP1] = useState<Side>({ id: null, name: '' });
  const [p2, setP2] = useState<Side>({ id: null, name: '' });
  const [winner, setWinner] = useState(0);
  const [score, setScore] = useState('');
  const [status, setStatus] = useState('PLANNED');
  const [time, setTime] = useState('');
  const [tournament, setTournament] = useState('');
  const [round, setRound] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!match) return;
    setP1({ id: match.player1_id, name: match.player1 || '' });
    setP2({ id: match.player2_id, name: match.player2 || '' });
    setWinner(match.winner || 0);
    setScore(match.score || '');
    setStatus(match.status || 'PLANNED');
    setTime(match.start_time || '');
    setTournament(match.tournament || '');
    setRound(match.round || '');
    setConfirmDelete(false);
  }, [match]);

  if (!match) return <Sheet open={false} />;

  const save = async (extra: Partial<Record<string, unknown>> = {}) => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        tournament, round, start_time: time || null, score, status, winner,
        ...(p1.id && p1.id > 0 ? { player1_id: p1.id } : { player1: p1.name }),
        ...(p2.id && p2.id > 0 ? { player2_id: p2.id } : { player2: p2.name }),
        ...extra,
      };
      onSaved(await api<DailyMatch>(`/daily/matches/${encodeURIComponent(match.id)}`, { method: 'PATCH', body }));
      toast.success('Сохранено, очки пересчитаны');
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api(`/daily/matches/${encodeURIComponent(match.id)}`, { method: 'DELETE' });
      toast.success('Матч удалён');
      onDeleted(match.id);
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const release = async () => {
    setBusy(true);
    try {
      const m = await api<DailyMatch>(`/daily/matches/${encodeURIComponent(match.id)}/release`, { method: 'POST' });
      toast.success('Матч снова обновляется из API');
      onSaved(m);
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const winnerBtn = (side: 1 | 2, s: Side) => (
    <button
      type="button"
      disabled={!s.name}
      onClick={() => {
        const w = winner === side ? 0 : side;
        setWinner(w);
        if (w) setStatus('COMPLETED');
        else if (status === 'COMPLETED') setStatus('PLANNED');
      }}
      className={cn(
        'flex h-11 items-center justify-between rounded-md border px-3 text-left text-sm transition-colors',
        winner === side ? 'border-success bg-success/15 font-semibold' : 'hover:bg-accent',
      )}
    >
      <span className="truncate">{s.name || '—'}</span>
      {winner === side && <Check className="h-4 w-4 text-success" />}
    </button>
  );

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{match.player1} — {match.player2}</SheetTitle>
          <SheetDescription>
            {[match.tournament, match.round].filter(Boolean).join(' · ')} · прогнозов: {match.picks}
            {match.source === 'sheet' && ' · пришёл из таблицы, после правки таблица его больше не меняет'}
            {match.source === 'api' && ' · обновляется из API, после правки парсер его больше не меняет'}
            {match.source === 'admin' && !match.id.startsWith('adm-') && ' · правится вручную, парсер его не трогает'}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 grid gap-5">
          <div className="grid gap-2">
            <p className="text-xs text-muted-foreground">Победитель (нажми ещё раз, чтобы снять)</p>
            <div className="grid grid-cols-2 gap-2">
              {winnerBtn(1, p1)}
              {winnerBtn(2, p2)}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Счёт"><Input value={score} onChange={(e) => setScore(e.target.value)} placeholder="6-4 3-6 7-6" /></Field>
            <Field label="Статус">
              <Select value={status} onValueChange={(v) => { setStatus(v); if (v !== 'COMPLETED') setWinner(0); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(DAILY_STATUS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Button disabled={busy} onClick={() => save()}>Сохранить</Button>

          <Separator />

          <p className="text-sm font-medium">Матч</p>
          <Field label="Игрок 1">
            <PlayerCombobox value={asPlayer(p1)} onChange={(p) => setP1(p ? { id: p.id, name: p.name_ru || p.name_en } : { id: null, name: '' })} />
          </Field>
          <Field label="Игрок 2">
            <PlayerCombobox value={asPlayer(p2)} onChange={(p) => setP2(p ? { id: p.id, name: p.name_ru || p.name_en } : { id: null, name: '' })} />
          </Field>
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <Field label="Начало (МСК)"><Input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} className="min-w-0" /></Field>
            <Field label="Раунд"><Input value={round} onChange={(e) => setRound(e.target.value)} placeholder="R32" /></Field>
          </div>
          <Field label="Турнир"><Input value={tournament} onChange={(e) => setTournament(e.target.value)} /></Field>
          <Button variant="outline" disabled={busy} onClick={() => save()}>Сохранить матч</Button>

          <Separator />

          {match.source === 'admin' && !match.id.startsWith('adm-') && (
            <Button variant="outline" disabled={busy} onClick={release}>Вернуть парсеру</Button>
          )}

          {confirmDelete ? (
            <div className="grid gap-2 rounded-md border border-destructive/50 p-3 text-sm">
              <p>Удалить матч{match.picks > 0 ? ` и ${match.picks} прогнозов на него` : ''}? Очки пересчитаются.</p>
              <div className="flex gap-2">
                <Button variant="destructive" size="sm" disabled={busy} onClick={remove}>Да, удалить</Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>Отмена</Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" className="justify-start text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 /> Удалить матч
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
