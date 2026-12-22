'use client';

import Link from 'next/link';
import useSWR from 'swr';
import { getSiteUser, waitAuth } from '@/lib/auth';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { CARD_LINK, SURFACE, SectionHead } from '@/components/home/shared';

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

const loadCabinet = async ([url]: [string, number | null]): Promise<Cabinet> => {
  const auth = await waitAuth();
  if (!auth) throw new Error('no auth');
  const r = await fetch(url, { headers: { Authorization: auth }, cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};

/** Данные живут в кэше SWR: при возврате в профиль видны сразу, свежие подтягиваются в фоне */
export function useCabinet() {
  // Игрок сайта в ключе, чтобы после смены аккаунта не показать чужой кабинет. В Telegram аккаунт один.
  const { data, error } = useSWR(['/api/users/profile/cabinet', getSiteUser()?.id ?? null], loadCabinet, { revalidateOnFocus: false });
  return { cabinet: data ?? null, failed: !!error };
}

const PLACE = ['', '#FFD60A', '#C7C7CC', '#D08C4A'];

const TrophyIcon = ({ color }: { color: string }) => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
  </svg>
);
const KIND_LABEL: Record<Trophy['kind'], string> = { tournament: 'Турнир', season: 'Сезон', room: 'Комната', daily: 'Дейли' };

const Count = ({ children }: { children: React.ReactNode }) => (
  <span className="text-[17px] font-semibold tabular-nums text-pc-muted/60">{children}</span>
);

/** Полка трофеев: лентой на телефоне, сеткой на компьютере */
export function TrophyShelf({ trophies }: { trophies: Trophy[] }) {
  const { impact } = useHapticFeedback();
  return (
    <section>
      <SectionHead title="Трофеи" extra={trophies.length > 0 && <Count>{trophies.length}</Count>} />
      {trophies.length === 0 ? (
        <p className={`${SURFACE} text-pretty rounded-[24px] p-5 text-[15px] leading-[20px] text-pc-muted`}>
          Займи место в тройке турнира, обыграй друзей в комнате или стань лучшим за день в Дейли, и трофей появится здесь.
        </p>
      ) : (
        <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 py-px scrollbar-hide md:-mx-6 md:scroll-px-6 md:px-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
          {trophies.map((t, i) => (
            <Link key={i} href={t.href} onClick={() => impact('light')}
              className={`${SURFACE} ${CARD_LINK} flex w-[164px] shrink-0 snap-start flex-col rounded-[20px] p-4 lg:w-auto`}>
              <span className="flex items-start justify-between">
                <TrophyIcon color={PLACE[t.place] || PLACE[1]} />
                <span className="text-[12px] font-medium leading-[16px] text-pc-muted">
                  {t.count && t.count > 1 ? `×${t.count}` : KIND_LABEL[t.kind]}
                </span>
              </span>
              <span className="mt-4 line-clamp-2 break-words text-[15px] font-semibold leading-[20px] text-pc-text">{t.title}</span>
              <span className="mt-1 line-clamp-2 text-[12px] leading-[16px] text-pc-muted">{t.subtitle}{t.year && t.kind !== 'season' ? ` · ${t.year}` : ''}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

/** Достижения: то, что копится, с прогрессом */
export function Achievements({ items }: { items: Achievement[] }) {
  const earned = items.filter((a) => a.earned).length;
  return (
    <section>
      <SectionHead title="Достижения" extra={<Count>{earned}/{items.length}</Count>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map((a) => (
          <div key={a.key} className={`${SURFACE} flex flex-col rounded-[20px] p-4`}>
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 break-words text-[15px] font-semibold leading-[20px] text-pc-text">{a.title}</span>
              {a.earned && (
                <span role="img" aria-label="Получено" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pc-lime text-pc-on-accent">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                </span>
              )}
            </div>
            <p className="mb-3 mt-1 text-pretty text-[12px] leading-[16px] text-pc-muted">{a.text}</p>
            <div className="mt-auto">
              <div className="h-1.5 overflow-hidden rounded-full bg-pc-chip">
                <div className="h-full rounded-full bg-pc-lime" style={{ width: `${(a.value / a.goal) * 100}%` }} />
              </div>
              <span className="mt-1.5 block text-[12px] leading-[16px] tabular-nums text-pc-muted">{a.value}{a.unit} из {a.goal}{a.unit}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
