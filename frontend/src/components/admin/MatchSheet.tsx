'use client';

import { useEffect, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { api, Draw, DrawIssue, DrawMatch, ISSUE_LABELS, Player, playerName } from './api';
import { Field, fromLocalInput, toLocalInput } from './Field';
import PlayerCombobox from './PlayerCombobox';

const STATUSES: { value: DrawMatch['status']; label: string }[] = [
  { value: 'finished', label: 'Сыгран' },
  { value: 'retired', label: 'Отказ по ходу матча (ret.)' },
  { value: 'walkover', label: 'Неявка (w/o)' },
  { value: 'bye', label: 'Bye (без соперника)' },
];

// «Квалифаер» в списке один, а в матче их может быть двое: у каждого места сервер заводит своего
const otherId = (p?: Player | null) => (p && /^квалифа[йи]?ер|^qualifier/i.test(p.name_ru || p.name_en) ? undefined : p?.id);

export default function MatchSheet({
  match,
  roundLabel,
  issues,
  team = false,
  onClose,
  onDraw,
}: {
  match: DrawMatch | null;
  roundLabel: string;
  issues: DrawIssue[];
  team?: boolean; // United Cup: в матче страны, у матча своё закрытие
  onClose: () => void;
  onDraw: (d: Draw) => void;
}) {
  const [winner, setWinner] = useState<number | null>(null);
  const [score, setScore] = useState('');
  const [status, setStatus] = useState<DrawMatch['status']>('finished');
  const [seed1, setSeed1] = useState('');
  const [seed2, setSeed2] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [busy, setBusy] = useState(false);
  // замена снявшегося игрока (LL / Q)
  const [repSide, setRepSide] = useState<1 | 2 | 0>(0);
  const [repPlayer, setRepPlayer] = useState<Player | null>(null);
  const [repSeed, setRepSeed] = useState('LL');
  const [repTransfer, setRepTransfer] = useState(true);

  useEffect(() => {
    if (!match) return;
    setWinner(match.winner_id);
    setScore(match.score || '');
    setStatus(match.status === 'scheduled' ? 'finished' : match.status);
    setSeed1(match.seed1 || '');
    setSeed2(match.seed2 || '');
    setStartsAt(toLocalInput(match.scheduled_at));
    setRepSide(0);
    setRepPlayer(null);
    setRepSeed('LL');
    setRepTransfer(true);
  }, [match]);

  if (!match) return <Sheet open={false} />;

  const run = async (fn: () => Promise<Draw>, ok?: string) => {
    setBusy(true);
    try {
      onDraw(await fn());
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const patch = (body: Record<string, unknown>) => run(() => api<Draw>(`/matches/${match.id}`, { method: 'PATCH', body }));
  const setPlayer = (side: 1 | 2, p: Player | null) => patch({ [`player${side}_id`]: p?.id ?? null });

  const saveResult = () =>
    run(() => api<Draw>(`/matches/${match.id}/result`, { method: 'POST', body: { winner_id: winner, score: score.trim() || null, status } }), 'Результат сохранён');
  const clearResult = () =>
    run(() => api<Draw>(`/matches/${match.id}/result`, { method: 'POST', body: { winner_id: null, score: null, status: 'scheduled' } }), 'Результат снят');

  const replace = () =>
    repSide && repPlayer && run(async () => {
      const r = await api<Draw & { replaced: { picks_moved: number } }>(`/matches/${match.id}/replace`, {
        method: 'POST', body: { side: repSide, new_player_id: repPlayer.id, seed: repSeed.trim(), transfer_picks: repTransfer },
      });
      toast.success(repTransfer ? `Заменено, прогнозов перенесено: ${r.replaced.picks_moved}` : 'Заменено');
      return r;
    });

  const players: (Player | null)[] = [match.player1, match.player2];
  const dirty = winner !== match.winner_id || (score.trim() || null) !== (match.score || null) || (match.winner_id && status !== match.status);

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            {roundLabel} · Матч {match.position}
            {match.locked && <Badge variant="secondary"><Lock className="h-3 w-3" /> ручная правка</Badge>}
          </SheetTitle>
          <SheetDescription>Победитель сам пройдёт в следующий круг. Если исправишь результат, неверный игрок уберётся из всех следующих кругов.</SheetDescription>
        </SheetHeader>

        {issues.length > 0 && (
          <div className="mb-4 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
            {issues.map((i, k) => <div key={k}>{ISSUE_LABELS[i.code]}</div>)}
          </div>
        )}

        <div className={cn('grid gap-5', busy && 'pointer-events-none opacity-60')}>
          <div className="grid gap-3">
            <p className="text-sm font-medium">{team ? 'Страны' : 'Игроки'}</p>
            {([1, 2] as const).map((side) => (
              <div key={side} className={team ? '' : 'grid grid-cols-[64px_1fr] gap-2'}>
                {!team && <Field label="Посев">
                  <Input
                    value={side === 1 ? seed1 : seed2}
                    onChange={(e) => (side === 1 ? setSeed1 : setSeed2)(e.target.value)}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v !== ((side === 1 ? match.seed1 : match.seed2) || '')) patch({ [`seed${side}`]: v || null });
                    }}
                    placeholder="—"
                  />
                </Field>}
                <Field label={`${team ? 'Страна' : 'Игрок'} ${side}`}>
                  <PlayerCombobox
                    teams={team}
                    placeholder={team ? 'Выбрать страну' : undefined}
                    value={players[side - 1]}
                    onChange={(p) => setPlayer(side, p)}
                    excludeId={otherId(players[2 - side])}
                  />
                </Field>
              </div>
            ))}
            {team ? (
              <Field label="Начало матча" hint="По твоему местному времени. С этой минуты прогноз на матч закрыт, остальные матчи остаются открыты.">
                <div className="flex gap-2">
                  <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
                  <Button variant="outline" disabled={startsAt === toLocalInput(match.scheduled_at)}
                    onClick={() => run(() => api<Draw>(`/matches/${match.id}`, { method: 'PATCH', body: { scheduled_at: fromLocalInput(startsAt) } }), 'Время сохранено')}>
                    Сохранить
                  </Button>
                </div>
              </Field>
            ) : <p className="text-xs text-muted-foreground">Посев: номер или WC, Q, LL.</p>}
          </div>

          {!team && (match.player1 || match.player2) && (
            <>
              <Separator />
              <div className="grid gap-3">
                <div>
                  <p className="text-sm font-medium">Снялся игрок</p>
                  <p className="text-xs text-muted-foreground">
                    Ставится лаки-лузер или квалифаер. Игрок меняется во всей сетке, прогнозы участников на снявшегося переходят к новому, очки пересчитываются.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {players.map((p, idx) => (
                    <button
                      key={idx}
                      disabled={!p}
                      onClick={() => setRepSide(repSide === idx + 1 ? 0 : ((idx + 1) as 1 | 2))}
                      className={cn(
                        'truncate rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:opacity-40',
                        repSide === idx + 1 ? 'border-warning bg-warning/10' : 'hover:bg-accent',
                      )}
                    >
                      {p ? playerName(p) : 'Слот пуст'}
                    </button>
                  ))}
                </div>
                {repSide !== 0 && (
                  <>
                    <div className="grid grid-cols-[1fr_72px] gap-2">
                      <Field label="Кто вместо">
                        <PlayerCombobox value={repPlayer} onChange={setRepPlayer} excludeId={otherId(players[2 - repSide])} />
                      </Field>
                      <Field label="Посев"><Input value={repSeed} onChange={(e) => setRepSeed(e.target.value)} placeholder="LL" /></Field>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox checked={repTransfer} onCheckedChange={(v) => setRepTransfer(v === true)} />
                      Перенести прогнозы участников на нового игрока
                    </label>
                    <Button variant="outline" disabled={!repPlayer} onClick={replace}>Заменить</Button>
                  </>
                )}
              </div>
            </>
          )}

          <Separator />

          <div className="grid gap-3">
            <p className="text-sm font-medium">Результат</p>
            <div className="grid gap-2">
              {players.map((p, idx) => (
                <button
                  key={idx}
                  disabled={!p}
                  onClick={() => p && setWinner(winner === p.id ? null : p.id)}
                  className={cn(
                    'flex items-center justify-between rounded-md border px-3 py-2.5 text-left text-sm transition-colors disabled:opacity-40',
                    p && winner === p.id ? 'border-success bg-success/10' : 'hover:bg-accent',
                  )}
                >
                  <span className="truncate">{p ? playerName(p) : 'Слот пуст'}</span>
                  {p && winner === p.id && <span className="flex items-center gap-1 text-success"><Check className="h-4 w-4" /> победил</span>}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Счёт"><Input value={score} onChange={(e) => setScore(e.target.value)} placeholder={team ? '2-1' : '6-4 3-6 7-6(5)'} /></Field>
              <Field label="Как закончился">
                <Select value={status} onValueChange={(v) => setStatus(v as DrawMatch['status'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={!winner || !dirty} onClick={saveResult}>Сохранить результат</Button>
              {match.winner_id && <Button variant="ghost" onClick={clearResult}>Снять результат</Button>}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
