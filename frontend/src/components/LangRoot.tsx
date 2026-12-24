'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useLang } from '@/hooks/useT';
import { getLang } from '@/lib/lang';
import { loadNames } from '@/lib/names';

/** Язык всей страницы: атрибут lang, словарь английских имён и показ страницы после LANG_WAIT */
export default function LangRoot() {
  const lang = useLang();
  usePathname();  // у админки и страниц входа язык свой
  useEffect(() => {
    if (lang !== getLang()) return;  // первый кадр всегда русский, как на сервере
    document.documentElement.lang = lang;
    document.documentElement.classList.remove('lang-wait');
    if (lang === 'en') void loadNames();
  }, [lang]);
  return null;
}
