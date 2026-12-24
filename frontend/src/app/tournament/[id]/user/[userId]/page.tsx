'use client';

import { use } from 'react';
import { useRouter } from 'next/navigation';
import ClosedBracket from '@/components/bracket/ClosedBracket';
import { Tournament } from '@/types';
import { useApi } from '@/hooks/useApi';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { useT } from '@/hooks/useT';

export default function UserBracketPage({ params }: { params: Promise<{ id: string; userId: string }> }) {
  const t = useT();
  const resolvedParams = use(params);
  const { id, userId } = resolvedParams;
  const router = useRouter();
  const { impact } = useHapticFeedback();
  
  const { data, error: failure } = useApi<Tournament & { viewing_user_name?: string }>(`/api/tournament/${id}/user/${userId}`);
  // 403 важнее кэша: сетку могли снова скрыть
  const error = failure?.status === 403 ? t('Сетка скрыта, пока турнир идет', 'This bracket is hidden until picks close') : failure && !data ? t('Не удалось загрузить сетку', 'Couldn’t load the bracket') : null;

  if (error) return <div className="flex min-h-dvh items-center justify-center bg-pc-base px-8 text-center font-onest text-[15px] text-pc-muted">{error}</div>;
  if (!data) return <div className="flex min-h-dvh items-center justify-center bg-pc-base font-onest"><span className="size-8 animate-spin rounded-full border-2 border-pc-chip border-t-pc-text" aria-label={t('Загрузка сетки', 'Loading bracket')} /></div>;

  return (
    <div className="relative">
        {/* Плашка сверху, чтобы было понятно, чью сетку мы смотрим */}
        <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-16 font-onest lg:top-[80px]">
            <div className="pointer-events-auto flex h-10 min-w-0 items-center gap-2 rounded-full bg-pc-base/70 pl-4 pr-1 shadow-[0_0_0_1px_rgba(190,215,255,0.08)] backdrop-blur-md">
                <span className="truncate text-[13px] font-semibold leading-[18px] text-pc-text">{t('Сетка игрока', 'Bracket by')}: {data.viewing_user_name}</span>
                <button
                    type="button"
                    aria-label={t('Закрыть', 'Close')}
                    onClick={() => { impact('light'); router.back(); }}
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pc-chip text-pc-text transition-[background-color,transform] duration-150 [@media(hover:hover)]:hover:bg-pc-chip-hover active:scale-[0.97] outline-none focus-visible:ring-2 focus-visible:ring-pc-text"
                >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden><path d="M18 6L6 18M6 6l12 12" /></svg>
                </button>
            </div>
        </div>

        {/* Рендерим сетку */}
        <ClosedBracket tournament={data} />
    </div>
  );
}
