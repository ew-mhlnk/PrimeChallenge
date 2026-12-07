'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { api, ApiError, Draw, ISSUE_LABELS, playerName, STATUS_LABELS, Tournament } from '@/components/admin/api';
import MatchCard from '@/components/admin/MatchCard';
import { Button, Card, Field, Input, Select, fromLocalInput, toLocalInput } from '@/components/admin/ui';

const EDITABLE = ['name', 'dates', 'type', 'tag', 'surface', 'month', 'image_url', 'description', 'defending_champion'] as const;

export default function TournamentPage() {
  const { id } = useParams<{ id: string }>();
  const [t, setT] = useState<Tournament | null>(null);
  const [draw, setDraw] = useState<Draw | null>(null);
  const [noDraw, setNoDraw] = useState(false);
  const [round, setRound] = useState<number>(1);
  const [form, setForm] = useState<Record<string, string>>({});
  const [newSize, setNewSize] = useState('64');
  const [onlyIssues, setOnlyIssues] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await api<Tournament[]>('/tournaments');
      const found = list.find((x) => String(x.id) === id) || null;
      setT(found);
      if (found) {
        const f: Record<string, string> = {};
        EDITABLE.forEach((k) => (f[k] = (found[k] as string) || ''));
        f.status = found.status || 'PLANNED';
        f.picks_close_at = toLocalInput(found.picks_close_at);
        setForm(f);
      }
      if (found?.draw_size) {
        setDraw(await api<Draw>(`/tournaments/${id}/draw`));
        setNoDraw(false);
      } else {
        setNoDraw(true);
      }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) toast.error((e as Error).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const issuesByMatch = useMemo(() => {
    const s = new Set<number>();
    draw?.issues.forEach((i) => s.add(i.match_id));
    return s;
  }, [draw]);

  if (!t) return <p className="text-gray-400">Загрузка…</p>;

  const legacy = t.bracket_mode === 'legacy';

  const saveTournament = async () => {
    try {
      const body: Record<string, unknown> = { status: form.status, picks_close_at: fromLocalInput(form.picks_close_at) };
      EDITABLE.forEach((k) => (body[k] = form[k] || null));
      const nt = await api<Tournament>(`/tournaments/${id}`, { method: 'PATCH', body });
      setT(nt);
      toast.success('Сохранено');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const createDraw = async () => {
    try {
      const d = await api<Draw>(`/tournaments/${id}/draw`, { method: 'POST', body: { draw_size: Number(newSize) } });
      setDraw(d);
      setT(d.tournament);
      setNoDraw(false);
      setRound(1);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const currentRound = draw?.rounds.find((r) => r.round_no === round) || draw?.rounds[0];
  const matches = (currentRound?.matches || []).filter((m) => !onlyIssues || issuesByMatch.has(m.id));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/tournaments" className="text-gray-400 hover:text-white text-sm">← Турниры</Link>
        <h1 className="text-xl font-semibold">{t.name}</h1>
        <span className="text-xs px-2 py-1 rounded bg-white/10">
          {legacy ? 'ведётся в Google-таблице' : STATUS_LABELS[t.status || 'PLANNED']}
        </span>
      </div>

      {legacy ? (
        <Card><p className="text-sm text-gray-400">Этот турнир из Google-таблицы. Он остаётся в архиве и редактируется там, как раньше.</p></Card>
      ) : (
        <Card>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="Название"><Input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Статус">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Прогнозы закрываются">
              <Input type="datetime-local" value={form.picks_close_at || ''} onChange={(e) => setForm({ ...form, picks_close_at: e.target.value })} />
            </Field>
            <Field label="Даты"><Input value={form.dates || ''} onChange={(e) => setForm({ ...form, dates: e.target.value })} /></Field>
            <Field label="Категория"><Input value={form.type || ''} onChange={(e) => setForm({ ...form, type: e.target.value })} /></Field>
            <Field label="Тег"><Input value={form.tag || ''} onChange={(e) => setForm({ ...form, tag: e.target.value })} /></Field>
            <Field label="Покрытие"><Input value={form.surface || ''} onChange={(e) => setForm({ ...form, surface: e.target.value })} /></Field>
            <Field label="Месяц"><Input value={form.month || ''} onChange={(e) => setForm({ ...form, month: e.target.value })} /></Field>
            <Field label="Действующий чемпион"><Input value={form.defending_champion || ''} onChange={(e) => setForm({ ...form, defending_champion: e.target.value })} /></Field>
            <Field label="Картинка (URL)"><Input value={form.image_url || ''} onChange={(e) => setForm({ ...form, image_url: e.target.value })} /></Field>
            <div className="sm:col-span-2">
              <Field label="Описание"><Input value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            </div>
          </div>
          <div className="mt-4 flex justify-end"><Button onClick={saveTournament}>Сохранить</Button></div>
        </Card>
      )}

      {!legacy && noDraw && (
        <Card className="flex flex-wrap items-end gap-3">
          <Field label="Размер сетки">
            <Select value={newSize} onChange={(e) => setNewSize(e.target.value)} className="w-32">
              {['128', '64', '32', '16', '8'].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
          <Button onClick={createDraw}>Создать пустую сетку</Button>
        </Card>
      )}

      {draw && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {draw.rounds.map((r) => {
              const n = r.matches.filter((m) => issuesByMatch.has(m.id)).length;
              return (
                <button
                  key={r.round_no}
                  onClick={() => setRound(r.round_no)}
                  className={`px-3 py-1.5 rounded-lg text-sm ${r.round_no === currentRound?.round_no ? 'bg-white text-black' : 'bg-white/10 hover:bg-white/20'}`}
                >
                  {r.label}
                  {n > 0 && <span className="ml-1.5 text-amber-400">•{n}</span>}
                </button>
              );
            })}
            <label className="flex items-center gap-2 text-sm text-gray-400 ml-auto">
              <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
              Только с проблемами
            </label>
          </div>

          {draw.champion && (
            <Card className="text-sm">🏆 Чемпион: <b>{playerName(draw.champion)}</b></Card>
          )}

          {draw.issues.length > 0 && (
            <Card className="text-sm">
              <p className="text-amber-400 mb-1">Требует внимания: {draw.issues.length}</p>
              <p className="text-gray-400">
                {Object.entries(
                  draw.issues.reduce<Record<string, number>>((acc, i) => ({ ...acc, [i.code]: (acc[i.code] || 0) + 1 }), {}),
                ).map(([code, n]) => `${ISSUE_LABELS[code] || code}: ${n}`).join(' · ')}
              </p>
            </Card>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {matches.map((m) => (
              <MatchCard key={m.id} match={m} highlight={issuesByMatch.has(m.id)} onDraw={setDraw} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
