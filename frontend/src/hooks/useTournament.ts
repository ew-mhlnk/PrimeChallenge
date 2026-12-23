'use client';

import { useCallback, useMemo } from 'react';
import { useSWRConfig } from 'swr';
import { Tournament } from '@/types';
import { apiKey, useApi } from '@/hooks/useApi';
import { PROGRESS_URL, PickProgress } from '@/hooks/usePickProgress';

const urlFor = (id: string) => `/api/tournament/${id}`;

/** Открытый круг: выбранный игроком, если он есть в сетке, иначе начальный. */
export const pickRound = (rounds: string[], chosen: string | null, start?: string | null): string | null =>
  [chosen, start].find((r) => r && rounds.includes(r)) || rounds[0] || null;

/** Турнир с сеткой и прогнозами текущего игрока. */
export function useTournament(id: string) {
  const { data, error, mutate } = useApi<Tournament>(urlFor(id));
  const tournament = useMemo(() => data && { ...data, status: String(data.status || '').trim().toUpperCase() }, [data]);
  return { tournament, failed: !data && !!error, retry: () => mutate() };
}

/**
 * Положить сохранённую сетку в кэш. Без этого при возврате на экран показывалась бы сетка до сохранения,
 * а следующее сохранение затирало бы новую. Ответы, запрошенные до сохранения, SWR после этого отбрасывает,
 * поэтому сразу перезапрашиваем турнир: пока шло сохранение, в сетке мог появиться новый матч.
 * Прогресс на главной обновляем тут же, чтобы при возврате кнопка не показывала старое число.
 */
export function useSetSavedBracket(id: string) {
  const { mutate } = useSWRConfig();
  return useCallback((bracket: Tournament['bracket'], progress: PickProgress) => {
    mutate<Tournament>(apiKey(urlFor(id)), (t) => t && { ...t, bracket, has_picks: true });
    mutate<Record<string, PickProgress>>(apiKey(PROGRESS_URL), (all) => all && { ...all, [id]: progress }, { revalidate: false });
  }, [id, mutate]);
}
