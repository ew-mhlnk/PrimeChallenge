'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { dropCache, readCache, writeCache } from './useCached';

// Вид списка турниров: поиск, фильтры, сортировка и прокрутка. Живёт, пока ходишь между списком
// и турнирами, поэтому «назад» возвращает на то же место. Уход в другой раздел его сбрасывает.
const KEY = '/ui/tournaments-view';

type Saved<V> = { view: V; tab: string; scrollY: number };

export const readListView = <V,>() => readCache<Saved<V>>(KEY)?.view;
export const dropListView = () => dropCache(KEY);

/** Запоминает вид при уходе со страницы и восстанавливает прокрутку, когда список готов (ready). */
export function useListView<V>(view: V, tab: string, ready: boolean) {
  const [saved] = useState(() => readCache<Saved<V>>(KEY));
  const restored = useRef(false);
  const latest = useRef<Saved<V>>({ view, tab, scrollY: saved?.scrollY ?? 0 });

  useLayoutEffect(() => {
    latest.current = { ...latest.current, view, tab };
  }, [view, tab]);

  useLayoutEffect(() => {
    if (!ready || restored.current) return;
    // Next при переходе сам прокручивает страницу наверх, поэтому ставим позицию следом, до отрисовки кадра
    const frame = requestAnimationFrame(() => {
      restored.current = true;
      if (saved && saved.tab === latest.current.tab) window.scrollTo({ top: saved.scrollY, behavior: 'instant' });
      else latest.current.scrollY = window.scrollY;
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, saved]);

  // Именно layout-эффект: слушатель должен сняться раньше, чем новая страница сдвинет прокрутку
  useLayoutEffect(() => {
    const onScroll = () => {
      if (restored.current) latest.current.scrollY = window.scrollY;
    };
    const save = () => writeCache(KEY, latest.current);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', save);
      save();
    };
  }, []);
}
