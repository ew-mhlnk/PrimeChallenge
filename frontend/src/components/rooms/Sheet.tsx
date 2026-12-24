'use client';

import { useEffect } from 'react';
import { BTN_CHIP, BTN_LIME, TEXT_LINK } from '@/components/home/shared';
import { INPUT } from '@/components/Screen';
import { useT } from '@/hooks/useT';

// Окно поверх страницы. На телефоне — карточка сверху, чтобы клавиатура не закрывала поле ввода
// (внизу экрана её перекрывают клавиатура и меню мини-аппа). На компьютере — по центру.
export default function Sheet({ open, onClose, title, closeLabel, children }: {
  open: boolean; onClose: () => void; title: string; closeLabel?: string; children: React.ReactNode;
}) {
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto px-3 pb-6 pt-[calc(env(safe-area-inset-top)+56px)] lg:items-center lg:px-0 lg:pt-0" role="dialog" aria-modal="true">
      <button type="button" aria-label={closeLabel ?? t('Закрыть', 'Close')} onClick={onClose} className="sheet-backdrop fixed inset-0 bg-pc-base/80" />
      <div className="sheet-panel relative w-full max-w-[440px] rounded-[28px] bg-pc-surface p-5 font-onest text-pc-text shadow-[0_0_0_1px_rgba(190,215,255,0.12)] lg:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[20px] font-bold leading-[26px] tracking-[-0.01em]">{title}</h2>
          <button type="button" onClick={onClose} aria-label={closeLabel ?? t('Закрыть', 'Close')}
            className={`relative flex size-8 shrink-0 items-center justify-center rounded-full before:absolute before:-inset-1.5 ${BTN_CHIP}`}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

/** Открытая / закрытая комната: два варианта с пояснением */
export function PrivacyPicker({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const t = useT();
  const opts = [
    { v: false, title: t('Открытая', 'Open'), text: t('Вступить может любой по ссылке, комната есть в поиске', 'Anyone with the link can join, and the room shows up in search') },
    { v: true, title: t('Закрытая', 'Private'), text: t('Только по заявке, ты одобряешь каждого. Таблицу видят участники', 'You approve every request to join. Only members see the table') },
  ];
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('Кто может вступить', 'Who can join')}>
      {opts.map((o) => (
        <button key={String(o.v)} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
          className={`rounded-[14px] p-3 text-left ${OPTION}
            ${value === o.v ? OPTION_ON : OPTION_OFF}`}>
          <span className="flex items-center gap-1.5 text-[15px] font-semibold leading-[20px]">
            {o.v ? <LockIcon /> : <GlobeIcon />}{o.title}
          </span>
          <span className="mt-1 block text-pretty text-[13px] leading-[18px] text-pc-muted">{o.text}</span>
        </button>
      ))}
    </div>
  );
}

export const LockIcon = ({ size = 13 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);
export const GlobeIcon = ({ size = 13 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </svg>
);

export const inputCls = `${INPUT} bg-pc-base`;
export const primaryBtn = `login-press flex h-12 w-full items-center justify-center rounded-full px-6 text-[17px] font-bold leading-[22px] disabled:pointer-events-none disabled:opacity-50 ${BTN_LIME}`;
export const ghostBtn = `login-press flex h-12 w-full items-center justify-center rounded-full px-6 text-[17px] font-semibold leading-[22px] ${TEXT_LINK}`;

// Вариант выбора в окне: выбранный обведён лаймом
export const OPTION = 'outline-none transition-[box-shadow,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-pc-text';
export const OPTION_ON = 'bg-pc-lime/[0.08] shadow-[inset_0_0_0_2px_#B8F227]';
export const OPTION_OFF = 'bg-pc-base shadow-[inset_0_0_0_1px_rgba(190,215,255,0.12)] active:bg-pc-surface-press';
