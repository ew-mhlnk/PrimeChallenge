'use client';

import { useCallback, useRef, useState } from 'react';
import { useSWRConfig } from 'swr';
import toast from 'react-hot-toast';
import { api, ApiError } from '@/lib/api';
import { requireLogin } from '@/lib/loginPrompt';
import { apiKey, useApi } from '@/hooks/useApi';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { DailyMatch } from '@/types';

const REFRESH_MS = 30_000;  // ловим LIVE-статусы; пока вкладка скрыта, опрос стоит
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
    refreshInterval: REFRESH_MS,
    onError: (e) => { if (isAuthError(e)) reloadOnce(); },
  });

  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const makePick = useCallback((matchId: string, winner: 1 | 2) => {
    if (!requireLogin('Чтобы угадывать победителей матчей дня, нужен аккаунт.')) return;
    impact('medium');

    const key = apiKey(url);  // день, в котором выбирали: пока сохраняем, игрок может открыть другой
    const show = () => mutate<DailyMatch[]>(key,
      (list) => list?.map((m) => (m.id === matchId ? { ...m, my_pick: winner } : m)), { revalidate: false });
    show();  // сразу красим кнопку, не дожидаясь сервера

    clearTimeout(timers.current[matchId]);
    const timer = setTimeout(async () => {
      const latest = () => timers.current[matchId] === timer;
      try {
        await api('/api/daily/pick', { method: 'POST', body: JSON.stringify({ match_id: matchId, winner }) });
        // Пока сохраняли, опрос мог вернуть список без этого выбора
        if (latest()) show();
      } catch (e) {
        console.error(e);
        notification('error');
        const text = (e as Error).message;
        if (isAuthError(e)) {
          toast.error('Сессия истекла. Обновите страницу!');
          setTimeout(reloadOnce, 1500);
        } else if (text === 'Match started' || text === 'Time expired') {
          toast.error('Матч уже начался! Ставки закрыты.');
        } else {
          toast.error('Ошибка сети. Прогноз не сохранен.');
        }
        // Выбор не сохранился: возвращаем на экран то, что лежит на сервере
        if (latest()) mutate(key);
      }
    }, SAVE_DELAY_MS);
    timers.current[matchId] = timer;
  }, [url, mutate, impact, notification]);

  return { matches: data ?? NONE, isLoading: !data && !error, makePick, selectedDate, setSelectedDate };
}
