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
import { useT } from '@/hooks/useT';

type Filter = 'ATP' | 'WTA' | 'ALL';
const FILTERS: { key: Filter; label: string }[] = [{ key: 'ATP', label: 'ATP' }, { key: 'WTA', label: 'WTA' }, { key: 'ALL', label: 'ALL' }];

function GrandSlamContent() {
  const t = useT();
  const params = useSearchParams();
  const atp = params.get('atp');
  const wta = params.get('wta');
  const [filter, setFilter] = useState<Filter>('ATP');
  const me = currentUserId();

  const url = filter === 'ALL' ? `/api/leaderboard/combined?ids=${atp},${wta}` : `/api/leaderboard/tournament/${filter === 'ATP' ? atp : wta}`;
  const { data, error, mutate } = useApi<LeaderboardEntry[]>(atp && wta ? url : null, { dedupingInterval: 60000, keepPreviousData: true });
  const rows = (data || []).map((e) => ({
    key: e.user_id, rank: e.rank, name: e.username, score: e.score, me: e.user_id === me,
    sub: t(`${e.correct_picks} ${plural(e.correct_picks, 'верный', 'верных', 'верных')}`, `${e.correct_picks} correct`),
  }));

  return (
    <Screen back title={params.get('name') || t('Большой шлем', 'Grand Slam')} subtitle={t('Рейтинг Большого шлема', 'Grand Slam rankings')}
      tabs={<Segmented label={t('Сетка', 'Draw')} options={FILTERS.map((f) => (f.key === 'ALL' ? { ...f, label: t('Вместе', 'Combined') } : f))} value={filter} onChange={setFilter} />}>
      <StandingsState loading={!data && !!(atp && wta)} failed={!!error && !data} onRetry={() => mutate()}
        empty={rows.length === 0 ? <EmptyState className="min-h-[180px]" text={t('Пока нет участников', 'No players yet')} /> : null}>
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
