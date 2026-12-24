'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { useApi } from '@/hooks/useApi';
import Screen from '@/components/Screen';
import { CARD_LINK, EmptyState, PRESS, SURFACE, SlamTag, TourTag, tourOf } from '@/components/home/shared';
import { datesText } from '@/lib/dates';
import { tournamentName } from '@/lib/names';
import { useT } from '@/hooks/useT';

interface TournamentRanked {
  id: number;
  name: string;
  dates: string;
  status: string;
  type: string;
  tag: string;
  month?: string | null;
  my_rank: number | null;
  total_participants: number;
  isGroup?: boolean;
  atpId?: number;
  wtaId?: number;
}

const TournamentRow = ({ item }: { item: TournamentRanked }) => {
  const t = useT();
  const { impact } = useHapticFeedback();
  const href = item.isGroup
    ? `/leaderboard/grandslam?atp=${item.atpId}&wta=${item.wtaId}&name=${encodeURIComponent(item.name)}`
    : `/leaderboard/tournaments/${item.id}`;
  const slam = item.isGroup || /ТБШ|SLAM/i.test(item.tag || '');

  return (
    <motion.li whileTap={PRESS} className="min-w-0">
      <Link href={href} onClick={() => impact('light')}
        className={`${SURFACE} ${CARD_LINK} flex min-h-[80px] items-center gap-4 rounded-[20px] px-4 py-3`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px] font-semibold leading-[22px]">{tournamentName(item.name)}</span>
          <span className="mt-1.5 flex items-center gap-1.5">
            {slam && <SlamTag size="sm" />}
            {item.isGroup ? <><TourTag tour="ATP" /><TourTag tour="WTA" /></> : <TourTag tour={tourOf(item)} />}
            <span className="ml-0.5 truncate text-[13px] leading-[18px] text-pc-muted">{datesText(item.dates)}</span>
          </span>
        </span>
        {item.isGroup ? null : item.my_rank ? (
          <span className="shrink-0 text-right">
            <span className="block text-[17px] font-bold leading-[22px] tabular-nums">
              {item.my_rank}<span className="font-medium text-pc-muted/70"> / {item.total_participants}</span>
            </span>
            <span className="block text-[12px] leading-[16px] text-pc-muted">{t('твоё место', 'your rank')}</span>
          </span>
        ) : <span className="shrink-0 text-[13px] leading-[18px] text-pc-muted/70">{t('без участия', 'didn’t play')}</span>}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="-ml-1 shrink-0 text-pc-muted opacity-70" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
      </Link>
    </motion.li>
  );
};

// Мужская и женская сетки одного Большого шлема в одном году показываются одной карточкой «M + W».
// Пары находим по названию и году, без привязки к ID турниров.
function groupSlams(data: TournamentRanked[]): TournamentRanked[] {
  const SLAMS: [string, string[]][] = [
    ['Australian Open', ['australian open', 'австрали']],
    ['Roland Garros', ['roland garros', 'ролан гаррос', 'french open']],
    ['Wimbledon', ['wimbledon', 'уимблдон']],
    ['US Open', ['us open', 'ю-эс опен', 'юэс опен']],
  ];
  const slamOf = (t: TournamentRanked) => {
    const n = t.name.toLowerCase();
    return SLAMS.find(([, keys]) => keys.some((k) => n.includes(k)))?.[0] || null;
  };
  const yearOf = (t: TournamentRanked) => t.month?.split('.')[1] || (t.dates?.match(/20\d{2}/)?.[0] ?? '');
  const sideOf = (t: TournamentRanked) => {
    const s = `${t.name} ${t.tag || ''} ${t.type || ''}`.toUpperCase();
    if (s.includes('WTA') || s.includes('ЖЕН') || s.includes('WOMEN')) return 'WTA';
    if (s.includes('ATP') || s.includes('МУЖ') || s.includes('MEN')) return 'ATP';
    return null;
  };

  const groups = new Map<string, TournamentRanked[]>();
  data.forEach((t) => {
    const slam = slamOf(t);
    if (!slam) return;
    const key = `${slam}|${yearOf(t)}`;
    groups.set(key, [...(groups.get(key) || []), t]);
  });

  const result: TournamentRanked[] = [];
  const used = new Set<number>();
  data.forEach((t) => {   // порядок как пришёл с бэкенда: свежие сверху
    if (used.has(t.id)) return;
    const slam = slamOf(t);
    const members = slam ? groups.get(`${slam}|${yearOf(t)}`) || [] : [];
    if (slam && members.length === 2) {
      let atp = members.find((x) => sideOf(x) === 'ATP');
      let wta = members.find((x) => sideOf(x) === 'WTA');
      if (!atp || !wta || atp.id === wta.id) [atp, wta] = members;
      result.push({
        id: 0, name: slam, dates: atp.dates, status: atp.status, type: 'Combined', tag: 'ТБШ',
        my_rank: null, total_participants: 0, isGroup: true, atpId: atp.id, wtaId: wta.id,
      });
      members.forEach((x) => used.add(x.id));
    } else {
      result.push(t);
      used.add(t.id);
    }
  });
  return result;
}

const GRID = 'grid grid-cols-[minmax(0,1fr)] gap-2 lg:grid-cols-2 lg:gap-3';

export default function TournamentListLeaderboard() {
  const t = useT();
  const { data, error, mutate } = useApi<TournamentRanked[]>('/api/leaderboard/list', { dedupingInterval: 60000 });
  const list = useMemo(() => groupSlams(data || []), [data]);

  return (
    <Screen back title={t('Рейтинги турниров', 'Tournament rankings')}>
      {error && !data ? (
        <EmptyState className="min-h-[220px]" text={t('Не удалось загрузить турниры', 'Couldn’t load the tournaments')} action={{ label: t('Повторить', 'Try again'), onClick: () => mutate() }} />
      ) : !data ? (
        <div className={GRID} role="status" aria-label={t('Загрузка турниров', 'Loading tournaments')}>
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-[80px] animate-pulse rounded-[20px] bg-pc-surface" />)}
        </div>
      ) : list.length === 0 ? (
        <EmptyState className="min-h-[220px]" text={t('Рейтинги появятся, когда откроется первая сетка', 'Rankings appear when the first bracket opens')} action={{ label: t('Календарь', 'Calendar'), href: '/archive' }} />
      ) : (
        <ul className={GRID}>{list.map((t) => <TournamentRow key={t.isGroup ? `g${t.atpId}` : t.id} item={t} />)}</ul>
      )}
    </Screen>
  );
}
