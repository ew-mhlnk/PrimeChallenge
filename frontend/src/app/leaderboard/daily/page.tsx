'use client';

import { useState } from 'react';
import { currentUserId } from '@/lib/auth';
import { plural } from '@/lib/plural';
import { useApi } from '@/hooks/useApi';
import Screen, { SearchInput, Segmented } from '@/components/Screen';
import { EmptyState } from '@/components/home/shared';
import { Standings, StandingsState } from '@/components/leaderboard/Standings';
import { tournamentName } from '@/lib/names';
import { useT } from '@/hooks/useT';

type Entry = { rank: number; user_id: number; username: string; total_points: number; correct_picks: number };

export default function DailyLeaderboardPage() {
  const t = useT();
  const me = currentUserId();
  const [query, setQuery] = useState('');

  // Вкладка текущего турнира Daily: название приходит с бэкенда. Она открыта, пока игрок не выбрал другую.
  const { data: currentInfo, error: currentError } = useApi<{ tournament: string | null }>('/api/daily/current-tournament');
  const current = currentInfo?.tournament || null;
  const [chosen, setFilter] = useState<'ALL' | 'CURRENT' | null>(null);
  const filter = chosen ?? (current ? 'CURRENT' : 'ALL');

  const url = !currentInfo && !currentError ? null
    : filter === 'CURRENT' && current ? `/api/daily/leaderboard?tournament_filter=${encodeURIComponent(current)}`
    : '/api/daily/leaderboard';
  const { data, error, mutate } = useApi<Entry[]>(url, { dedupingInterval: 60000, keepPreviousData: true });

  const rows = (data || []).map((e) => ({
    key: e.user_id, rank: e.rank, name: e.username, score: e.total_points, me: e.user_id === me,
    sub: t(`${e.correct_picks} ${plural(e.correct_picks, 'верный', 'верных', 'верных')}`, `${e.correct_picks} correct`),
  }));
  const q = query.trim().toLowerCase();

  return (
    <Screen back title={t('Рейтинг Дейли', 'Daily rankings')} subtitle={current ? undefined : t('Весь сезон', 'Full season')}
      tabs={current ? (
        <Segmented label={t('Период', 'Period')} value={filter} onChange={setFilter}
          options={[{ key: 'CURRENT', label: tournamentName(current) }, { key: 'ALL', label: t('Весь сезон', 'Full season') }]} />
      ) : undefined}>
      <StandingsState loading={!data} failed={!!error && !data} onRetry={() => mutate()}
        empty={rows.length === 0 ? <EmptyState className="min-h-[180px]" text={t('Очков пока нет: рейтинг появится после первых сыгранных матчей', 'No points yet: the rankings appear once the first matches are played')} action={{ label: t('Матчи дня', 'Today’s matches'), href: '/daily' }} /> : null}>
        <Standings rows={rows} list={q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows} searching={!!q}
          search={<SearchInput value={query} onChange={setQuery} placeholder={t('Найти игрока', 'Find a player')} />} />
      </StandingsState>
    </Screen>
  );
}
