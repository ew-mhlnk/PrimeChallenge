'use client';

import { useApi } from '@/hooks/useApi';

export const PROGRESS_URL = '/api/tournaments/progress';

/** Сколько матчей заполнено в сетке из тех, где есть кого выбирать. */
export type PickProgress = { picked: number; total: number };

/** Прогресс игрока по открытым сеткам, ключ — id турнира. */
export const usePickProgress = () => useApi<Record<string, PickProgress>>(PROGRESS_URL).data;
