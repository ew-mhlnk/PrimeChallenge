'use client';

import Link from 'next/link';
import { useApi } from '@/hooks/useApi';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { CARD_LINK, SURFACE, SectionHead } from '@/components/home/shared';
import { tr } from '@/lib/lang';
import type { Pair } from '@/lib/lang';
import { tournamentName } from '@/lib/names';
import { useT } from '@/hooks/useT';

// Личный кабинет: данные, трофеи и достижения. Плитки статистики — в Dashboard.tsx.

type Bucket = { tournaments: number; points: number; correct: number; decided: number; accuracy: number | null };
type SurfaceRow = Bucket & { surface: string; avg_points: number | null };
type Cell = Bucket & { surface: string; category: string };
type Trophy = { kind: 'tournament' | 'season' | 'room' | 'daily'; place: number; title: string; subtitle: string; year: number | null; href: string; count?: number };
type Achievement = { key: string; title: string; text: string; value: number; goal: number; earned: boolean; unit: string };
export type DailyDay = { date: string; correct: number; total: number; points: number };
export type HistoryRow = {
  tournament_id: number; name: string; tag: string | null; surface: string | null; category: string;
  year: number | null; start?: string | null; points: number; correct: number; decided: number;
  accuracy: number | null; rank: number | null; participants: number; done: boolean;
};
export type Cabinet = {
  user: { id: number; name: string; since: string | null };
  summary: {
    tournaments: number; points: number; correct: number; decided: number; accuracy: number | null;
    best_rank: { rank: number; participants: number; name: string; tournament_id: number } | null;
    podiums: number; daily_points: number; daily_accuracy: number | null; rooms: number;
  };
  matrix: { surfaces: string[]; categories: string[]; cells: Cell[]; by_surface: SurfaceRow[]; best_surface: string | null; unknown: number };
  trophies: Trophy[];
  achievements: Achievement[];
  daily_days?: DailyDay[];
  history: HistoryRow[];
};

export function useCabinet() {
  const { data, error } = useApi<Cabinet>('/api/users/profile/cabinet');
  return { cabinet: data ?? null, failed: !!error };
}

const PLACE = ['', '#FFD60A', '#C7C7CC', '#D08C4A'];

const TrophyIcon = ({ color }: { color: string }) => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
  </svg>
);
const KIND_LABEL: Record<Trophy['kind'], Pair> = {
  tournament: ['Турнир', 'Tournament'], season: ['Сезон', 'Season'], room: ['Комната', 'Room'], daily: ['Дейли', 'Daily'],
};

/** Тексты трофея приходят с сервера по-русски, английские собираем из тех же чисел и имён */
function trophyText(x: Trophy): { title: string; subtitle: string } {
  const [a, b] = x.subtitle.match(/\d+/g) || [];
  if (x.kind === 'room') return { title: x.title, subtitle: tr(x.subtitle, `Best in the room · ${tournamentName(x.subtitle.split(' · ').slice(1).join(' · '))}`) };
  if (x.kind === 'daily') return { title: tr(x.title, 'Best Daily day'), subtitle: tr(x.subtitle, `${x.count} ${x.count === 1 ? 'day' : 'days'} with the top score`) };
  return {
    title: x.kind === 'season' ? tr(x.title, `Season ${x.year}`) : tournamentName(x.title),
    subtitle: tr(x.subtitle, `Rank ${a} of ${b}`),
  };
}

const ACHIEVEMENTS_EN: Record<string, [title: string, text: string]> = {
  first: ['First bracket', 'Fill in the bracket of any tournament'],
  ten: ['Regular', 'Play 10 tournaments'],
  hundred: ['Century', 'Pick 100 bracket matches correctly'],
  slams: ['Grand Slam', 'Play all 4 Grand Slams in one season'],
  surfaces: ['All-rounder', 'Play tournaments on hard, clay and grass'],
  sniper: ['Sharpshooter', 'Get 70% of matches right in one tournament'],
  daily: ['Daily master', 'Pick 50 Daily matches correctly'],
  rooms: ['Life of the party', 'Join 3 rooms'],
};

const Count = ({ children }: { children: React.ReactNode }) => (
  <span className="text-[17px] font-semibold tabular-nums text-pc-muted/60">{children}</span>
);

/** Полка трофеев: лентой на телефоне, сеткой на компьютере */
export function TrophyShelf({ trophies }: { trophies: Trophy[] }) {
  const t = useT();
  const { impact } = useHapticFeedback();
  return (
    <section>
      <SectionHead title={t('Трофеи', 'Trophies')} extra={trophies.length > 0 && <Count>{trophies.length}</Count>} />
      {trophies.length === 0 ? (
        <p className={`${SURFACE} text-pretty rounded-[24px] p-5 text-[15px] leading-[20px] text-pc-muted`}>
          {t('Займи место в тройке турнира, обыграй друзей в комнате или стань лучшим за день в Дейли, и трофей появится здесь.',
            'Finish in a tournament’s top three, beat your friends in a room or have the best day in Daily, and a trophy will appear here.')}
        </p>
      ) : (
        <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 py-px scrollbar-hide md:-mx-6 md:scroll-px-6 md:px-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
          {trophies.map((x, i) => (
            <Link key={i} href={x.href} onClick={() => impact('light')}
              className={`${SURFACE} ${CARD_LINK} flex w-[164px] shrink-0 snap-start flex-col rounded-[20px] p-4 lg:w-auto`}>
              <span className="flex items-start justify-between">
                <TrophyIcon color={PLACE[x.place] || PLACE[1]} />
                <span className="text-[12px] font-medium leading-[16px] text-pc-muted">
                  {x.count && x.count > 1 ? `×${x.count}` : t(...KIND_LABEL[x.kind])}
                </span>
              </span>
              <span className="mt-4 line-clamp-2 break-words text-[15px] font-semibold leading-[20px] text-pc-text">{trophyText(x).title}</span>
              <span className="mt-1 line-clamp-2 text-[12px] leading-[16px] text-pc-muted">{trophyText(x).subtitle}{x.year && x.kind !== 'season' ? ` · ${x.year}` : ''}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

/** Достижения: то, что копится, с прогрессом */
export function Achievements({ items }: { items: Achievement[] }) {
  const t = useT();
  const earned = items.filter((a) => a.earned).length;
  return (
    <section>
      <SectionHead title={t('Достижения', 'Achievements')} extra={<Count>{earned}/{items.length}</Count>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map((a) => (
          <div key={a.key} className={`${SURFACE} flex flex-col rounded-[20px] p-4`}>
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 break-words text-[15px] font-semibold leading-[20px] text-pc-text">{t(a.title, ACHIEVEMENTS_EN[a.key]?.[0] ?? a.title)}</span>
              {a.earned && (
                <span role="img" aria-label={t('Получено', 'Earned')} className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pc-lime text-pc-on-accent">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                </span>
              )}
            </div>
            <p className="mb-3 mt-1 text-pretty text-[12px] leading-[16px] text-pc-muted">{t(a.text, ACHIEVEMENTS_EN[a.key]?.[1] ?? a.text)}</p>
            <div className="mt-auto">
              <div className="h-1.5 overflow-hidden rounded-full bg-pc-chip">
                <div className="h-full rounded-full bg-pc-lime" style={{ width: `${(a.value / a.goal) * 100}%` }} />
              </div>
              <span className="mt-1.5 block text-[12px] leading-[16px] tabular-nums text-pc-muted">{a.value}{a.unit} {t('из', 'of')} {a.goal}{a.unit}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
