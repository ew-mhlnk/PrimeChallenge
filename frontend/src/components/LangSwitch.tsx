'use client';

import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { useLang } from '@/hooks/useT';
import { Lang, setLang } from '@/lib/lang';

const LANGS: { key: Lang; name: string }[] = [{ key: 'ru', name: 'Русский' }, { key: 'en', name: 'English' }];

/** Переключатель RU / EN: язык меняется сразу во всём приложении */
export function LangSwitch({ className = '' }: { className?: string }) {
  const lang = useLang();
  const { selection } = useHapticFeedback();
  return (
    <div role="group" aria-label={lang === 'en' ? 'Language' : 'Язык'} className={`flex shrink-0 rounded-full bg-pc-surface p-1 ${className}`}>
      {LANGS.map((l) => (
        <button key={l.key} type="button" lang={l.key} aria-label={l.name} aria-pressed={lang === l.key}
          onClick={() => { selection(); setLang(l.key); }}
          className={`relative h-9 w-10 rounded-full text-[14px] font-semibold uppercase leading-[20px] outline-none transition-colors duration-150 before:absolute before:-inset-y-1 before:inset-x-0 focus-visible:ring-2 focus-visible:ring-pc-text ${lang === l.key ? 'bg-pc-text text-pc-on-accent' : 'text-pc-muted [@media(hover:hover)]:hover:text-pc-text'}`}>
          {l.key}
        </button>
      ))}
    </div>
  );
}
