'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import useTournaments from '@/hooks/useTournaments';
import { roomsApi } from '@/lib/rooms';
import { LockIcon } from '@/components/rooms/Sheet';

// Рейтинг комнат: чья компания сильнее. Очки комнаты = сумма очков её участников за турнир или сезон.

type RatingRow = {
  code: string; name: string; is_private: boolean; members_count: number; played: number;
  score: number; correct_picks: number; avg: number; rank: number; is_mine: boolean;
};
type Rating = { season: number | null; tournament_id: number | null; rows: RatingRow[]; total: number };

const GRADIENTS = [
  'bg-gradient-to-br from-[#141E30] to-[#243B55]', 'bg-gradient-to-br from-[#232526] to-[#414345]',
  'bg-gradient-to-br from-[#1e130c] to-[#9a8478]', 'bg-gradient-to-br from-[#16222A] to-[#3A6073]',
  'bg-gradient-to-br from-[#191654] to-[#43C6AC]', 'bg-gradient-to-br from-[#000000] to-[#434343]',
];
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const RING = ['', 'ring-[#FFD700] shadow-[0_0_15px_rgba(255,215,0,0.3)]', 'ring-[#C0C0C0] shadow-[0_0_10px_rgba(192,192,192,0.2)]', 'ring-[#CD7F32] shadow-[0_0_10px_rgba(205,127,50,0.2)]'];
const RANK_TEXT = ['text-[#5F6067]', 'text-[#FFD700]', 'text-[#C0C0C0]', 'text-[#CD7F32]'];

function RoomAvatar({ r, size }: { r: RatingRow; size: 'sm' | 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'w-16 h-16 text-lg' : size === 'md' ? 'w-12 h-12 text-sm' : 'w-10 h-10 text-xs';
  return (
    <div className={`${cls} relative z-10 flex items-center justify-center rounded-full font-bold text-white/90 ring-1 ${RING[r.rank] || 'ring-white/10'} ${GRADIENTS[hash(r.code) % GRADIENTS.length]}`}>
      {r.name.trim().slice(0, 2).toUpperCase()}
    </div>
  );
}

const BackIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 19L8 12L15 5" /></svg>
);

const sub = (r: RatingRow) => `${r.played} из ${r.members_count} играли · в среднем ${r.avg}`;

export default function RoomsRatingPage() {
  const router = useRouter();
  const { impact } = useHapticFeedback();
  const { tournaments } = useTournaments();
  const [scope, setScope] = useState<number | 'season'>('season');
  const [data, setData] = useState<Rating | null>(null);

  useEffect(() => {
    setData(null);
    roomsApi<Rating>(`/rating${scope === 'season' ? '' : `?tournament_id=${scope}`}`)
      .then(setData).catch(() => setData({ season: null, tournament_id: null, rows: [], total: 0 }));
  }, [scope]);

  const tabs = useMemo(() => (tournaments || [])
    .filter((t) => ['ACTIVE', 'CLOSED', 'COMPLETED'].includes(String(t.status).toUpperCase()))
    .sort((a, b) => Number(b.id) - Number(a.id))
    .slice(0, 12), [tournaments]);

  const rows = data?.rows || [];
  const [top1, top2, top3] = rows;
  const mine = rows.filter((r) => r.is_mine).sort((a, b) => a.rank - b.rank)[0];

  const Podium = ({ r, place }: { r?: RatingRow; place: 1 | 2 | 3 }) => {
    if (!r) return null;
    const pos = place === 1 ? 'bottom-[160px] left-1/2 -translate-x-1/2 w-[110px] z-30'
      : place === 2 ? 'bottom-[125px] left-[10%] w-[90px] z-20' : 'bottom-[105px] right-[10%] w-[90px] z-20';
    return (
      <Link href={`/rooms/${r.code}`} onClick={() => impact('light')} className={`absolute flex flex-col items-center ${pos}`}>
        {place === 1 && <div className="mb-1 text-lg text-[#FFD700] drop-shadow-[0_0_10px_rgba(255,215,0,0.5)]">👑</div>}
        <RoomAvatar r={r} size={place === 1 ? 'lg' : 'md'} />
        <span className={`mt-1.5 w-full truncate text-center drop-shadow-md ${place === 1 ? 'text-[13px] font-bold text-white' : `text-[11px] font-semibold ${place === 2 ? 'text-gray-300' : 'text-[#B87C59]'}`}`}>{r.name}</span>
        <span className={`mt-0.5 rounded bg-black/40 px-1.5 text-[10px] font-bold ${place === 1 ? 'text-[#FFD700]' : 'text-gray-400'}`}>{r.score} pts</span>
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-[#141414] pb-32 text-white lg:pb-16">
      <header className="sticky top-0 z-30 border-b border-white/5 bg-[#141414]/95 px-6 pb-4 pt-6 backdrop-blur-md lg:top-16">
        <div className="relative flex min-h-[40px] items-center justify-center">
          <button onClick={() => { impact('light'); router.back(); }} aria-label="Назад"
            className="absolute left-0 flex h-10 w-10 items-center justify-center rounded-full border border-white/5 bg-[#1C1C1E] transition-transform active:scale-90">
            <BackIcon />
          </button>
          <div className="flex flex-col items-center">
            <h1 className="text-[18px] font-bold leading-none tracking-tight">Рейтинг комнат</h1>
            <span className="mt-0.5 text-[10px] text-[#8E8E93]">Сумма очков всех участников</span>
          </div>
        </div>
      </header>

      <main className="mx-auto mt-5 flex w-full max-w-[720px] flex-col gap-4 px-4">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-hide">
          {[{ id: 'season' as const, label: `Сезон ${new Date().getFullYear()}` }, ...tabs.map((t) => ({ id: Number(t.id), label: t.name }))].map((t) => (
            <button key={String(t.id)} onClick={() => { impact('light'); setScope(t.id); }}
              className={`flex-shrink-0 rounded-full px-4 py-2 text-[12px] font-bold transition-[transform,background-color,color] duration-150 active:scale-[0.97]
                ${scope === t.id ? 'bg-white text-black' : 'border border-white/5 bg-[#1C1C1E] text-[#8E8E93]'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {!data ? (
          <div className="mt-16 flex justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[#00B2FF] border-t-transparent" /></div>
        ) : rows.length === 0 ? (
          <div className="mt-12 flex flex-col items-center gap-3 text-center">
            <p className="text-[15px] font-semibold">Пока ни одна комната не набрала очков</p>
            <p className="max-w-[280px] text-[13px] text-[#8E8E93]">Создай комнату с друзьями, и она появится здесь после первого турнира.</p>
            <Link href="/rooms?create=1" className="login-press mt-2 rounded-[14px] bg-[#00B2FF] px-6 py-3 text-[15px] font-semibold">Создать комнату</Link>
          </div>
        ) : (
          <>
            {/* Пьедестал */}
            <div className="relative mb-0 mt-2 h-[280px] w-full">
              <div className="absolute bottom-0 left-0 right-0 z-10 flex h-[150px] items-end justify-center">
                <div className="relative h-full w-full max-w-[380px]">
                  <Image src="/images/stand.webp" alt="" fill className="object-contain object-bottom" priority quality={100} unoptimized />
                </div>
              </div>
              <div className="absolute inset-0 mx-auto max-w-[380px]">
                <Podium r={top2} place={2} />
                <Podium r={top1} place={1} />
                <Podium r={top3} place={3} />
              </div>
            </div>

            {/* Моя комната */}
            {mine && (
              <Link href={`/rooms/${mine.code}`} onClick={() => impact('light')} className="sticky top-[80px] z-20 bg-[#141414] pb-2 lg:top-[144px]">
                <div className="leaderboard-card relative flex h-[60px] w-full items-center justify-between overflow-hidden border border-[#00B2FF]/30 px-4 shadow-lg">
                  <div className="pointer-events-none absolute inset-0 bg-[#00B2FF]/5" />
                  <div className="relative z-10 flex min-w-0 items-center gap-3">
                    <span className="w-6 text-center text-sm font-bold text-[#00B2FF]">#{mine.rank}</span>
                    <RoomAvatar r={mine} size="sm" />
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-[13px] font-bold leading-tight">{mine.name} (твоя)</span>
                      <span className="text-[10px] text-[#5F6067]">{sub(mine)}</span>
                    </div>
                  </div>
                  <div className="relative z-10 text-right">
                    <span className="text-[16px] font-bold text-[#00B2FF]">{mine.score}</span>
                    <span className="block text-[9px] uppercase text-[#5F6067]">pts</span>
                  </div>
                </div>
              </Link>
            )}

            {/* Список */}
            <div className="relative z-10 flex flex-col gap-2">
              {rows.map((r) => (
                <Link key={r.code} href={`/rooms/${r.code}`} onClick={() => impact('light')}>
                  <div className={`leaderboard-card flex h-[58px] w-full items-center justify-between px-4 transition-transform active:scale-[0.99] ${r.is_mine ? 'border border-[#00B2FF]/20' : ''}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`w-6 text-center text-sm font-bold ${RANK_TEXT[r.rank] || RANK_TEXT[0]}`}>{r.rank}</span>
                      <RoomAvatar r={r} size="sm" />
                      <div className="flex min-w-0 flex-col">
                        <span className="flex items-center gap-1 truncate text-[13px] font-medium text-[#EBEBF5]">
                          {r.is_private && <span className="shrink-0 text-[#5F6067]"><LockIcon size={11} /></span>}
                          <span className="truncate">{r.name}</span>
                        </span>
                        <span className="text-[10px] text-[#5F6067]">{sub(r)}</span>
                      </div>
                    </div>
                    <span className="pl-3 text-[15px] font-bold">{r.score}</span>
                  </div>
                </Link>
              ))}
            </div>

            <Link href="/rooms" onClick={() => impact('light')} className="mx-auto mt-2 rounded-full px-4 py-2 text-[13px] font-semibold text-[#00B2FF]">
              Мои комнаты и создать новую
            </Link>
          </>
        )}
      </main>
    </div>
  );
}
