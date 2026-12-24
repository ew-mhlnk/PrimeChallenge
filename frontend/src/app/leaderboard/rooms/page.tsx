'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { useApi } from '@/hooks/useApi';
import Screen from '@/components/Screen';
import { BTN_CHIP, EmptyState } from '@/components/home/shared';
import { Standings, StandingsState } from '@/components/leaderboard/Standings';
import { Scope, ScopePills } from '@/components/rooms/ScopePills';
import { locale } from '@/lib/dates';
import { useT } from '@/hooks/useT';

// Рейтинг комнат: чья компания сильнее. Очки комнаты = сумма очков её участников за турнир или сезон.

type RatingRow = {
  code: string; name: string; is_private: boolean; members_count: number; played: number;
  score: number; correct_picks: number; avg: number; rank: number; is_mine: boolean;
};
type Rating = { season: number | null; tournament_id: number | null; rows: RatingRow[]; total: number };

export default function RoomsRatingPage() {
  const t = useT();
  const { impact } = useHapticFeedback();
  const [scope, setScope] = useState<Scope>('season');
  const { data, error, mutate } = useApi<Rating>(`/api/rooms/rating${scope === 'season' ? '' : `?tournament_id=${scope}`}`);

  const rows = (data?.rows || []).map((r) => ({
    key: r.code, rank: r.rank, name: r.name, score: r.score, me: r.is_mine, href: `/rooms/${r.code}`, locked: r.is_private,
    sub: t(`среднее ${r.avg.toLocaleString(locale())} · играли ${r.played}/${r.members_count}`, `average ${r.avg.toLocaleString(locale())} · ${r.played}/${r.members_count} played`),
  }));

  return (
    <Screen back title={t('Рейтинг комнат', 'Room rankings')} subtitle={t('Сумма очков всех участников', 'Total points of all members')}>
      <div className="mb-5 lg:mb-8"><ScopePills value={scope} onChange={setScope} /></div>
      <StandingsState loading={!data} failed={!!error && !data} onRetry={() => mutate()}
        empty={rows.length === 0 ? (
          <EmptyState className="min-h-[220px]" text={t('Пока ни одна комната не набрала очков. Создай свою с друзьями, и она появится здесь после первого турнира', 'No room has any points yet. Create one with your friends and it will show up here after the first tournament')}
            action={{ label: t('Создать комнату', 'Create a room'), href: '/rooms?create=1' }} />
        ) : null}>
        <Standings rows={rows} square mineLabel={t('Твоя комната', 'Your room')} />
        <Link href="/rooms" onClick={() => impact('light')}
          className={`mt-4 flex h-12 items-center justify-center rounded-full px-6 text-[17px] font-semibold lg:ml-auto lg:w-fit ${BTN_CHIP}`}>
          {t('Мои комнаты', 'My rooms')}
        </Link>
      </StandingsState>
    </Screen>
  );
}
