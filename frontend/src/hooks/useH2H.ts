'use client';

import { useCallback, useMemo } from 'react';
import { useApi } from '@/hooks/useApi';

// Личные встречи. Сервер отдаёт их из своей базы, загружает заранее (backend/services/h2h.py).

/** Пара и счёт встреч: p1 и p2 — ID игроков, wins — победы первого и второго */
export type H2HScore = { p1: number; p2: number; wins: [number, number] };
export type H2HMeeting = {
  date: string; tournament: string; round: string; winner: 1 | 2;
  sets: [string, string][] | null; result: [number, number] | null;
};

type Draw = { players: [number, string][]; pairs: [number, number, number, number][] };

const REFRESH_MS = 120_000;  // пары догружаются по мере прогнозов

/** Счёт встреч по именам из сетки. null — не встречались или ещё не загружено */
export function useDrawH2H(tournamentId: number) {
  const { data } = useApi<Draw>(`/api/h2h/tournament/${tournamentId}`, { refreshInterval: REFRESH_MS });
  const { at, met } = useMemo(() => {
    const at = new Map(data?.players.map(([, name], i) => [name, i]));
    const met = new Map(data?.pairs.map(([a, b, w1, w2]) => [`${a}:${b}`, [w1, w2] as [number, number]]));
    return { at, met };
  }, [data]);
  return useCallback((name1?: string, name2?: string): H2HScore | null => {
    const a = at.get(name1 ?? ''), b = at.get(name2 ?? '');
    if (!data || a === undefined || b === undefined) return null;
    const wins = met.get(`${a}:${b}`) ?? (met.get(`${b}:${a}`)?.slice().reverse() as [number, number] | undefined);
    return wins ? { p1: data.players[a][0], p2: data.players[b][0], wins } : null;
  }, [data, at, met]);
}

export const useMeetings = (h: H2HScore) => useApi<{ wins: [number, number]; matches: H2HMeeting[] }>(`/api/h2h?p1=${h.p1}&p2=${h.p2}`);
