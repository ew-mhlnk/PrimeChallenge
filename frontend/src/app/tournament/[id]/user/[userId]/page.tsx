'use client';

import { inTelegram, getAuthSync } from '@/lib/auth';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ClosedBracket from '@/components/bracket/ClosedBracket';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';

// Хелпер авторизации
const waitForTelegram = async () => {
    let attempts = 0;
    while (typeof window !== 'undefined' && !getAuthSync() && inTelegram() && attempts < 20) {
        await new Promise(r => setTimeout(r, 100));
        attempts++;
    }
    return typeof window !== 'undefined' ? getAuthSync() : '';
};

export default function UserBracketPage({ params }: { params: Promise<{ id: string; userId: string }> }) {
  const resolvedParams = use(params);
  const { id, userId } = resolvedParams;
  const router = useRouter();
  const { impact } = useHapticFeedback();
  
  const [data, setData] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userName, setUserName] = useState<string>('');

  useEffect(() => {
      const load = async () => {
          try {
              const initData = await waitForTelegram();
              const res = await fetch(`/api/tournament/${id}/user/${userId}`, {
                  headers: { Authorization: initData || '' }
              });
              
              if (res.status === 403) {
                  setError("Сетка скрыта, пока турнир идет");
                  return;
              }
              if (!res.ok) throw new Error('Ошибка загрузки');
              
              const json = await res.json();
              if (json.viewing_user_name) setUserName(json.viewing_user_name);
              setData(json);
          } catch (e) {
              console.error(e);
              setError("Не удалось загрузить сетку");
          } finally {
              setLoading(false);
          }
      };
      load();
  }, [id, userId]);

  if (loading) return <div className="flex min-h-dvh items-center justify-center bg-pc-base font-onest"><span className="size-8 animate-spin rounded-full border-2 border-pc-chip border-t-pc-text" aria-label="Загрузка сетки" /></div>;
  if (error) return <div className="flex min-h-dvh items-center justify-center bg-pc-base px-8 text-center font-onest text-[15px] text-pc-muted">{error}</div>;
  if (!data) return null;

  return (
    <div className="relative">
        {/* Плашка сверху, чтобы было понятно, чью сетку мы смотрим */}
        <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-16 font-onest lg:top-[80px]">
            <div className="pointer-events-auto flex h-10 min-w-0 items-center gap-2 rounded-full bg-pc-base/70 pl-4 pr-1 shadow-[0_0_0_1px_rgba(190,215,255,0.08)] backdrop-blur-md">
                <span className="truncate text-[13px] font-semibold leading-[18px] text-pc-text">Сетка игрока: {userName}</span>
                <button
                    type="button"
                    aria-label="Закрыть"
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