'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, Draw, DrawMatch, Player } from './api';
import PlayerPicker from './PlayerPicker';

const STATUS_OPTIONS: { value: DrawMatch['status']; label: string }[] = [
  { value: 'scheduled', label: 'не сыгран' },
  { value: 'finished', label: 'сыгран' },
  { value: 'retired', label: 'отказ (ret.)' },
  { value: 'walkover', label: 'неявка (w/o)' },
  { value: 'bye', label: 'bye' },
];

export default function MatchCard({
  match,
  highlight,
  onDraw,
}: {
  match: DrawMatch;
  highlight: boolean;
  onDraw: (d: Draw) => void;
}) {
  const [score, setScore] = useState(match.score || '');
  const [status, setStatus] = useState<DrawMatch['status']>(match.status);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setScore(match.score || '');
    setStatus(match.status);
  }, [match.score, match.status]);

  const run = async (fn: () => Promise<Draw>) => {
    setBusy(true);
    try {
      onDraw(await fn());
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const setPlayer = (side: 1 | 2, p: Player | null) =>
    run(() => api<Draw>(`/matches/${match.id}`, { method: 'PATCH', body: { [`player${side}_id`]: p?.id ?? null } }));

  const setSeed = (side: 1 | 2, seed: string) =>
    run(() => api<Draw>(`/matches/${match.id}`, { method: 'PATCH', body: { [`seed${side}`]: seed || null } }));

  const setWinner = (winnerId: number | null) => {
    const st = winnerId === null ? 'scheduled' : status === 'scheduled' ? 'finished' : status;
    return run(() =>
      api<Draw>(`/matches/${match.id}/result`, {
        method: 'POST',
        body: { winner_id: winnerId, score: winnerId === null ? null : score || null, status: st },
      }),
    );
  };

  const row = (side: 1 | 2) => {
    const p = side === 1 ? match.player1 : match.player2;
    const seed = side === 1 ? match.seed1 : match.seed2;
    const isWinner = p && match.winner_id === p.id;
    return (
      <div className={`flex items-center gap-1.5 rounded-md px-1 ${isWinner ? 'bg-green-500/15' : ''}`}>
        <input
          className="bg-transparent border border-white/10 rounded px-1 py-1 text-xs w-9 text-center"
          defaultValue={seed || ''}
          key={`${match.id}-${side}-${seed}`}
          placeholder="#"
          title="Посев: 1, 2… или WC, Q, LL"
          onBlur={(e) => e.target.value !== (seed || '') && setSeed(side, e.target.value.trim())}
        />
        <div className="flex-1 min-w-0">
          <PlayerPicker value={p} onChange={(np) => setPlayer(side, np)} />
        </div>
        <button
          disabled={!p || busy}
          title="Победитель"
          onClick={() => setWinner(isWinner ? null : p!.id)}
          className={`text-xs px-2 py-1 rounded ${isWinner ? 'bg-green-500 text-black' : 'bg-white/10 hover:bg-white/20'} disabled:opacity-30`}
        >
          ✓
        </button>
      </div>
    );
  };

  return (
    <div className={`bg-[#1c1c1e] border rounded-lg p-2 flex flex-col gap-1.5 ${highlight ? 'border-amber-400/70' : 'border-white/10'} ${busy ? 'opacity-60' : ''}`}>
      <div className="flex items-center justify-between text-[10px] text-gray-500 px-1">
        <span>Матч {match.position}</span>
        <span>
          {match.locked && 'ручная правка'}
        </span>
      </div>
      {row(1)}
      {row(2)}
      <div className="flex items-center gap-1.5 px-1">
        <input
          className="bg-transparent border border-white/10 rounded px-2 py-1 text-xs flex-1 min-w-0"
          value={score}
          placeholder="Счёт"
          onChange={(e) => setScore(e.target.value)}
          onBlur={() => match.winner_id && score !== (match.score || '') && setWinner(match.winner_id)}
        />
        <select
          className="bg-[#2c2c2e] border border-white/10 rounded px-1 py-1 text-xs"
          value={status}
          onChange={(e) => {
            const st = e.target.value as DrawMatch['status'];
            setStatus(st);
            if (match.winner_id || st === 'scheduled') {
              run(() =>
                api<Draw>(`/matches/${match.id}/result`, {
                  method: 'POST',
                  body: { winner_id: st === 'scheduled' ? null : match.winner_id, score: score || null, status: st },
                }),
              );
            }
          }}
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
