'use client';

import { useMemo } from 'react';
import { Tournament } from '@/types';
import { useApi } from '@/hooks/useApi';

// Месяц турнира для календаря: 'MM.YYYY' (так же его собирает выбор месяца в календаре).
// В старой таблице встречаются '01.2026' и '1.2026', из админки приходит '01.2026'.
function normalizeMonth(m: string | null | undefined): string | undefined {
  if (!m) return undefined;
  const [mm, yy] = m.split('.').map(Number);
  return mm && yy ? `${String(mm).padStart(2, '0')}.${yy}` : m;
}

const NONE: Tournament[] = [];

/** Все турниры (без сеток): главная, календарь, вкладки рейтингов. */
export default function useTournaments() {
  const { data, error } = useApi<Tournament[]>('/api/tournaments');
  const tournaments = useMemo(() => data?.map((t) => ({ ...t, month: normalizeMonth(t.month) })) ?? NONE, [data]);
  return { tournaments, isLoading: !data && !error, error: !data && error ? error.message : null };
}
