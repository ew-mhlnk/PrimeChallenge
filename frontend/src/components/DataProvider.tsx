'use client';

import { useEffect } from 'react';
import { SWRConfig, SWRConfiguration, useSWRConfig } from 'swr';
import { urlOf } from '@/hooks/useApi';
import { startLiveUpdates, topicsOf } from '@/lib/liveUpdates';

const MAX_RETRIES = 3;

const config: SWRConfiguration = {
  // «Нет доступа» и «не найдено» повтором не лечатся, остальное пробуем ещё несколько раз
  onErrorRetry: (error, _key, _config, revalidate, { retryCount }) => {
    if ((error?.status >= 400 && error?.status < 500) || retryCount > MAX_RETRIES) return;
    setTimeout(() => revalidate({ retryCount }), 2000 * 2 ** retryCount);
  },
};

type TelegramEvents = { onEvent?: (name: string, cb: () => void) => void; offEvent?: (name: string, cb: () => void) => void };

/** Пока экран открыт, следит за изменениями на сервере и обновляет только то, что изменилось. */
function LiveUpdates() {
  const { mutate } = useSWRConfig();
  useEffect(() => startLiveUpdates((changed) => {
    mutate((key) => topicsOf(urlOf(key)).some((topic) => changed.has(topic)));
  }), [mutate]);
  return null;
}

/** Общие настройки кэша данных. SWR сам обновляет открытый экран, когда вкладка снова видна. */
export default function DataProvider({ children }: { children: React.ReactNode }) {
  // Telegram, когда мини-апп разворачивают, не везде шлёт visibilitychange, но шлёт своё событие activated
  useEffect(() => {
    const refresh = () => { window.dispatchEvent(new Event('focus')); };
    let webApp: TelegramEvents | undefined;
    let tries = 0;
    const timer = setInterval(() => {
      webApp = window.Telegram?.WebApp as TelegramEvents | undefined;
      if (webApp) webApp.onEvent?.('activated', refresh);
      if (webApp || ++tries > 50) clearInterval(timer);
    }, 100);
    return () => { clearInterval(timer); webApp?.offEvent?.('activated', refresh); };
  }, []);

  return <SWRConfig value={config}><LiveUpdates />{children}</SWRConfig>;
}
