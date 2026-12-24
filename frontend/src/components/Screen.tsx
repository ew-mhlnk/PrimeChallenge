'use client';

import { useRouter } from 'next/navigation';
import { MotionConfig } from 'framer-motion';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BackIcon } from '@/components/BackIcon';
import { BTN_CHIP } from '@/components/home/shared';
import { useT } from '@/hooks/useT';

// Каркас экрана: фон, поля и шапка. Телефон: липкая шапка, колонка до 720. Компьютер: контейнер 1280
// (narrow — 720), шапка обычной строкой, потому что сверху уже липкое меню сайта.
// Высота липкой шапки лежит в --head: от неё считают отступ блоки, которые прилипают под шапкой (Standings).
const PAD = 'mx-auto w-full max-w-[720px] px-4 md:px-6';

export default function Screen({ title, subtitle, back, backLabel, right, tabs, narrow, lang, children }: {
  title: string;
  subtitle?: React.ReactNode;
  /** Кнопка «Назад»: true — предыдущий экран, строка — конкретный адрес. У разделов таб-бара её нет */
  back?: true | string;
  backLabel?: string;
  right?: React.ReactNode;
  tabs?: React.ReactNode;
  narrow?: boolean;
  /** Язык экрана, если он не совпадает с языком приложения */
  lang?: string;
  children: React.ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const { impact } = useHapticFeedback();
  const width = narrow ? 'lg:max-w-[720px] lg:px-0' : 'lg:max-w-[1280px] lg:px-8';
  const goBack = () => {
    impact('light');
    if (typeof back === 'string') router.push(back); else router.back();
  };

  return (
    <MotionConfig reducedMotion="user">
      <div lang={lang} className="min-h-screen bg-pc-base pb-32 font-onest text-pc-text lg:pb-16"
        style={{ ['--head' as string]: `calc(${tabs ? 169 : 105}px + env(safe-area-inset-top))` }}>
        <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-pc-base/90 pb-3 pt-[calc(48px+env(safe-area-inset-top))] backdrop-blur-xl lg:static lg:border-0 lg:bg-transparent lg:pb-0 lg:pt-10 lg:backdrop-blur-none">
          <div className={`${PAD} ${width}`}>
            <div className="flex h-11 items-center gap-3">
              {back && (
                <button type="button" onClick={goBack} aria-label={backLabel ?? t('Назад', 'Back')}
                  className={`relative flex size-10 shrink-0 items-center justify-center rounded-full before:absolute before:-inset-0.5 ${BTN_CHIP}`}>
                  <BackIcon />
                </button>
              )}
              <div className="min-w-0 flex-1">
                <h1 className={`truncate font-bold lg:text-[28px] lg:leading-[34px] lg:tracking-[-0.02em] ${back ? 'text-[20px] leading-[26px] tracking-[-0.01em]' : 'text-[28px] leading-[34px] tracking-[-0.02em]'}`}>
                  {title}
                </h1>
                {subtitle && <p className="truncate text-[13px] leading-[18px] text-pc-muted">{subtitle}</p>}
              </div>
              {right}
            </div>
            {tabs && <div className="mt-3 lg:mt-6 lg:max-w-[520px]">{tabs}</div>}
          </div>
        </header>
        <main className={`${PAD} ${width} pt-5 lg:pt-8`}>{children}</main>
      </div>
    </MotionConfig>
  );
}

/** Переключатель на 2–3 варианта во всю ширину */
export function Segmented<K extends string>({ label, options, value, onChange }: {
  label: string; options: { key: K; label: string }[]; value: K; onChange: (k: K) => void;
}) {
  const { impact } = useHapticFeedback();
  return (
    <div role="group" aria-label={label} className="flex rounded-full bg-pc-surface p-1">
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => { impact('light'); onChange(o.key); }}
          className={`h-11 min-w-0 flex-1 truncate rounded-full px-3 text-[15px] font-semibold leading-[20px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-pc-text ${value === o.key ? 'bg-pc-text text-pc-on-accent' : 'text-pc-muted [@media(hover:hover)]:hover:text-pc-text'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const INPUT = 'h-12 w-full rounded-[14px] px-4 text-[16px] leading-[24px] text-pc-text outline-none transition-shadow duration-150 ' +
  'placeholder:text-pc-muted/60 shadow-[0_0_0_1px_rgba(190,215,255,0.12)] focus:shadow-[0_0_0_2px_#F2F5FA]';

export const SearchInput = ({ value, onChange, placeholder, maxLength }: {
  value: string; onChange: (v: string) => void; placeholder: string; maxLength?: number;
}) => (
  <div className="relative">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden
      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-pc-muted opacity-70"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg>
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} maxLength={maxLength}
      className={`${INPUT} appearance-none bg-pc-surface !pl-11 [&::-webkit-search-cancel-button]:hidden`} />
  </div>
);
