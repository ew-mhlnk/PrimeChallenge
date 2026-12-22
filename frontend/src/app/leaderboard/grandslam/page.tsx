'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { currentUserId } from '@/lib/auth';
import { plural } from '@/lib/plural';
import { useApi } from '@/hooks/useApi';
import { LeaderboardEntry } from '@/types';
import Screen, { Segmented } from '@/components/Screen';
import { EmptyState } from '@/components/home/shared';
import { Standings, StandingsState } from '@/components/leaderboard/Standings';

type Filter = 'ATP' | 'WTA' | 'ALL';
const FILTERS: { key: Filter; label: string }[] = [{ key: 'ATP', label: 'ATP' }, { key: 'WTA', label: 'WTA' }, { key: 'ALL', label: 'Вместе' }];

function GrandSlamContent() {
  const params = useSearchParams();
  const atp = params.get('atp');
  const wta = params.get('wta');
  const [filter, setFilter] = useState<Filter>('ATP');
  const me = currentUserId();

  const url = filter === 'ALL' ? `/api/leaderboard/combined?ids=${atp},${wta}` : `/api/leaderboard/tournament/${filter === 'ATP' ? atp : wta}`;
  const { data, error, mutate } = useApi<LeaderboardEntry[]>(atp && wta ? url : null, { dedupingInterval: 60000, keepPreviousData: true });
  const rows = (data || []).map((e) => ({
    key: e.user_id, rank: e.rank, name: e.username, score: e.score, me: e.user_id === me,
    sub: `${e.correct_picks} ${plural(e.correct_picks, 'верный', 'верных', 'верных')}`,
  }));

  return (
    <Screen back title={params.get('name') || 'Большой шлем'} subtitle="Рейтинг Большого шлема"
      tabs={<Segmented label="Сетка" options={FILTERS} value={filter} onChange={setFilter} />}>
      <StandingsState loading={!data && !!(atp && wta)} failed={!!error && !data} onRetry={() => mutate()}
        empty={rows.length === 0 ? <EmptyState className="min-h-[180px]" text="Пока нет участников" /> : null}>
        <Standings rows={rows} />
      </StandingsState>
    </Screen>
  );
}

export default function GrandSlamLeaderboard() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-pc-base" />}>
      <GrandSlamContent />
    </Suspense>
  );
}
