'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSWRConfig } from 'swr';
import toast from 'react-hot-toast';
import { api, ApiError } from '@/lib/api';
import { requireLogin } from '@/lib/loginPrompt';
import { apiKey, useApi } from '@/hooks/useApi';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { DailyMatch } from '@/types';
import { tr } from '@/lib/lang';
import { watchLive } from '@/lib/liveUpdates';

const SAVE_DELAY_MS = 500;  // ждём, не передумает ли игрок
const NONE: DailyMatch[] = [];

// Вход протух: перезагрузка берёт новый. Не чаще раза в минуту, иначе с мёртвым токеном страница мигает без конца
const RELOAD_KEY = 'pc_auth_reload';
function reloadOnce() {
  if (Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) || 0) < 60_000) return;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
}

const isAuthError = (e: unknown) => e instanceof ApiError && (e.status === 401 || e.status === 403);

const urlFor = (d: Date) =>
  `/api/daily/matches?target_date=${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function useDailyChallenge() {
  const { impact, notification } = useHapticFeedback();
  const { mutate } = useSWRConfig();
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const url = urlFor(selectedDate);

  const { data, error } = useApi<DailyMatch[]>(url, {
    onError: (e) => { if (isAuthError(e)) reloadOnce(); },
  });

  const hasLive = !!data?.some((m) => m.status === 'LIVE');
  useEffect(() => (hasLive ? watchLive(url) : undefined), [hasLive, url]);

  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const makePick = useCallback((matchId: string, winner: 1 | 2) => {
    if (!requireLogin(tr('Чтобы угадывать победителей матчей дня, нужен аккаунт.', 'You need an account to pick the winners of today’s matches.'))) return;
    impact('medium');

    const key = apiKey(url);  // день, в котором выбирали: пока сохраняем, игрок может открыть другой
    const show = () => mutate<DailyMatch[]>(key,
      (list) => list?.map((m) => (m.id === matchId ? { ...m, my_pick: winner } : m)), { revalidate: false });
    show();  // сразу красим кнопку, не дожидаясь сервера

    clearTimeout(timers.current[matchId]);
    const timer = setTimeout(async () => {
      const latest = () => timers.current[matchId] === timer;
      try {
        await api('/api/daily/pick', { method: 'POST', body: JSON.stringify({ match_id: matchId, winner }), resend: latest });
        // Пока сохраняли, обновление могло вернуть список без этого выбора
        if (latest()) show();
      } catch (e) {
        if (!latest()) return;  // игрок уже выбрал другое, о нём скажет свой запрос
        console.error(e);
        notification('error');
        const text = (e as Error).message;
        if (isAuthError(e)) {
          toast.error(tr('Сессия истекла. Обновите страницу!', 'Your session has expired. Please refresh the page.'));
          setTimeout(reloadOnce, 1500);
        } else if (text === 'Match started' || text === 'Time expired') {
          toast.error(tr('Матч уже начался! Ставки закрыты.', 'The match has started, picks are closed.'));
        } else {
          toast.error(tr('Ошибка сети. Прогноз не сохранен.', 'Network error. Your pick wasn’t saved.'));
        }
        // Выбор не сохранился: возвращаем на экран то, что лежит на сервере
        mutate(key);
      }
    }, SAVE_DELAY_MS);
    timers.current[matchId] = timer;
  }, [url, mutate, impact, notification]);

  return { matches: data ?? NONE, isLoading: !data && !error, makePick, selectedDate, setSelectedDate };
}
