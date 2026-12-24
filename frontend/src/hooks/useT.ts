import { useSyncExternalStore } from 'react';
import { getLang, Lang, onLang, show, Tr } from '@/lib/lang';
import { namesVersion, onNames } from '@/lib/names';

export const useLang = (): Lang => useSyncExternalStore(onLang, getLang, () => 'ru');

/**
 * Тексты компонента на языке игрока: const t = useT(); t('Комнаты', 'Rooms').
 * Перерисовывает компонент при смене языка и когда загрузился словарь имён. Нужен и там, где своих текстов нет,
 * но есть даты или имена (lib/dates, lib/names).
 */
export function useT(): Tr {
  const lang = useLang();
  useSyncExternalStore(onNames, namesVersion, () => 0);
  return show(lang);
}
