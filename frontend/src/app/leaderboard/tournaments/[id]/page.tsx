'use client';

import { use } from 'react';
import { currentUserId } from '@/lib/auth';
import { plural } from '@/lib/plural';
import { useApi } from '@/hooks/useApi';
import useTournaments from '@/hooks/useTournaments';
import { LeaderboardEntry } from '@/types';
import Screen from '@/components/Screen';
import { EmptyState } from '@/components/home/shared';
import { Standings, StandingsState } from '@/components/leaderboard/Standings';
import { useT } from '@/hooks/useT';
import { tournamentName } from '@/lib/names';

// Просмотр чужих сеток временно отключён. Включить: true (откроется, когда приём прогнозов закрыт)
const OPEN_PICKS = false;

export default function TournamentLeaderboardPage({ params }: { params: Promise<{ id: string }> }) {
  const t = useT();
  const { id } = use(params);
  const me = currentUserId();
  const { data, error, mutate } = useApi<LeaderboardEntry[]>(`/api/leaderboard/tournament/${id}`, { dedupingInterval: 60000 });
  // Название и статус берём из общего списка: сама сетка (сотни КБ) здесь не нужна
  const { tournaments } = useTournaments();
  const info = tournaments.find((x) => String(x.id) === id);
  const canViewPicks = OPEN_PICKS && (info?.status === 'CLOSED' || info?.status === 'COMPLETED');

  const rows = (data || []).map((e) => ({
    key: e.user_id, rank: e.rank, name: e.username, score: e.score, me: e.user_id === me,
    sub: t(`${e.correct_picks} ${plural(e.correct_picks, 'верный', 'верных', 'верных')}`, `${e.correct_picks} correct`),
    href: canViewPicks && e.user_id !== me ? `/tournament/${id}/user/${e.user_id}` : undefined,
  }));

  return (
    <Screen back title={info ? tournamentName(info.name) : t('Турнир', 'Tournament')} subtitle={t('Рейтинг турнира', 'Tournament rankings')}>
      <StandingsState loading={!data} failed={!!error && !data} onRetry={() => mutate()}
        empty={rows.length === 0 ? <EmptyState className="min-h-[180px]" text={t('Пока нет участников', 'No players yet')} /> : null}>
        <Standings rows={rows} />
      </StandingsState>
    </Screen>
  );
}
