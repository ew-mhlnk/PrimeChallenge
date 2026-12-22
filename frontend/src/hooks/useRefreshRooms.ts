'use client';

import { useCallback } from 'react';
import { useSWRConfig } from 'swr';
import { urlOf } from '@/hooks/useApi';

/** Обновить комнаты в кэше после действия игрока. */
export function useRefreshRooms() {
  const { mutate } = useSWRConfig();

  /** Всё о комнатах: открытая таблица, списки, рейтинг. Ждёт, пока обновится то, что на экране. */
  const refreshAll = useCallback(() => mutate((key) => urlOf(key).startsWith('/api/rooms')), [mutate]);

  /** Забыть списки: после создания, выхода или удаления комнаты старый список не должен мелькнуть. */
  const refreshLists = useCallback(() => mutate(
    (key) => /^\/api\/rooms(\/public|\/rating|\?|$)/.test(urlOf(key)), undefined, { revalidate: true },
  ), [mutate]);

  return { refreshAll, refreshLists };
}
