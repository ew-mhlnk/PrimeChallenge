'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { api, DailyMatch, Player } from './api';
import { Field } from './Field';
import PlayerCombobox from './PlayerCombobox';

type Preview = { line: number; start_time: string; player1: string; player1_id: number | null; player2: string; player2_id: number | null };
type BulkResult = { created: DailyMatch[]; preview: Preview[]; errors: { line: number; text: string }[] };

export default function DailyAddDialog({
  open,
  onOpenChange,
  day,
  tournaments,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  day: string;
  tournaments: string[];
  onCreated: () => void;
}) {
  const [tab, setTab] = useState('bulk');
  const [tournament, setTournament] = useState('');
  const [round, setRound] = useState('');
  const [date, setDate] = useState(day);
  const [time, setTime] = useState('');
  const [p1, setP1] = useState<Player | null>(null);
  const [p2, setP2] = useState<Player | null>(null);
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<BulkResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setDate(day);
      setPreview(null);
    }
  }, [open, day]);

  // Предпросмотр списка: кого узнали из базы игроков, какие строки не разобрали.
  useEffect(() => {
    if (tab !== 'bulk' || !text.trim() || !tournament.trim() || !date) {
      setPreview(null);
      return;
    }
    const t = setTimeout(() => {
      api<BulkResult>('/daily/matches/bulk', { method: 'POST', body: { tournament, round, day: date, text, dry_run: true } })
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 350);
    return () => clearTimeout(t);
  }, [tab, text, tournament, round, date]);

  const done = (n: number) => {
    toast.success(n === 1 ? 'Матч добавлен' : `Добавлено матчей: ${n}`);
    setText('');
    setP1(null);
    setP2(null);
    setTime('');
    onCreated();
    onOpenChange(false);
  };

  const createOne = async () => {
    setBusy(true);
    try {
      await api('/daily/matches', {
        method: 'POST',
        body: { tournament, round: round || null, start_time: date ? `${date}T${time || '00:00'}` : null, player1_id: p1?.id, player2_id: p2?.id },
      });
      done(1);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const createBulk = async () => {
    setBusy(true);
    try {
      const r = await api<BulkResult>('/daily/matches/bulk', { method: 'POST', body: { tournament, round, day: date, text } });
      if (r.errors.length) {
        setPreview(r);
        toast.error('Есть строки, которые не получилось разобрать');
      } else done(r.created.length);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const okBulk = !!preview && preview.errors.length === 0 && preview.preview.length > 0;
  const unknown = preview ? preview.preview.flatMap((p) => [!p.player1_id && p.player1, !p.player2_id && p.player2].filter(Boolean)) : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Добавить матчи Daily</DialogTitle>
          <DialogDescription>Время указывай московское, как раньше в таблице.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Field label="Турнир">
              <Input list="daily-tournaments" value={tournament} onChange={(e) => setTournament(e.target.value)} placeholder="Australian Open" />
              <datalist id="daily-tournaments">{tournaments.map((t) => <option key={t} value={t} />)}</datalist>
            </Field>
          </div>
          <Field label="Раунд"><Input value={round} onChange={(e) => setRound(e.target.value)} placeholder="R32" /></Field>
          <Field label="День"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="bulk">Списком</TabsTrigger>
            <TabsTrigger value="one">Один матч</TabsTrigger>
          </TabsList>
          <TabsContent value="bulk" className="grid gap-3">
            <Field label="Матчи, по одному в строке" hint="Формат: «12:30 Синнер - Алькарас». Время можно не писать.">
              <Textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={'11:00 Синнер - Фриц\n13:30 Алькарас — Рууд\nСабаленка - Гауфф'} className="font-mono text-sm" />
            </Field>
            {preview && (
              <div className="grid gap-1 rounded-md border p-3 text-sm">
                {preview.preview.map((p) => (
                  <div key={p.line} className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-success" />
                    <span className="w-12 tabular-nums text-muted-foreground">{p.start_time.slice(11, 16)}</span>
                    <span className={p.player1_id ? '' : 'text-warning'}>{p.player1}</span>
                    <span className="text-muted-foreground">—</span>
                    <span className={p.player2_id ? '' : 'text-warning'}>{p.player2}</span>
                  </div>
                ))}
                {preview.errors.map((e) => (
                  <div key={e.line} className="flex items-center gap-2 text-destructive">
                    <AlertTriangle className="h-3.5 w-3.5" /> строка {e.line} не разобрана: {e.text}
                  </div>
                ))}
                {unknown.length > 0 && (
                  <p className="mt-1 text-xs text-warning">
                    Жёлтым отмечены имена, которых нет в базе игроков. Матч всё равно добавится, но лучше потом выбрать игрока из списка.
                  </p>
                )}
              </div>
            )}
          </TabsContent>
          <TabsContent value="one" className="grid gap-3 sm:grid-cols-2">
            <Field label="Игрок 1"><PlayerCombobox value={p1} onChange={setP1} excludeId={p2?.id} /></Field>
            <Field label="Игрок 2"><PlayerCombobox value={p2} onChange={setP2} excludeId={p1?.id} /></Field>
            <Field label="Время (МСК)"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Отмена</Button>
          {tab === 'bulk' ? (
            <Button disabled={busy || !okBulk || !tournament.trim()} onClick={createBulk}>
              Добавить {preview?.preview.length ? preview.preview.length : ''}
            </Button>
          ) : (
            <Button disabled={busy || !p1 || !p2 || !tournament.trim()} onClick={createOne}>Добавить</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
