'use client';

import { useEffect } from 'react';

// Окно поверх страницы. На телефоне — карточка сверху, чтобы клавиатура не закрывала поле ввода
// (внизу экрана её перекрывают клавиатура и меню мини-аппа). На компьютере — по центру.
export default function Sheet({ open, onClose, title, children }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode;
}) {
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
      <button type="button" aria-label="Закрыть" onClick={onClose} className="sheet-backdrop fixed inset-0 bg-black/60 backdrop-blur-[2px]" />
      <div className="sheet-panel relative w-full max-w-[440px] rounded-[28px] border border-white/[0.08] bg-[#1C1C1E] p-5 text-white shadow-[0_24px_60px_-12px_rgba(0,0,0,0.6)] lg:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#8E8E93] transition-transform duration-150 active:scale-[0.94]">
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
  const opts = [
    { v: false, title: 'Открытая', text: 'Вступить может любой по ссылке, комната есть в поиске' },
    { v: true, title: 'Закрытая', text: 'Только по заявке, ты одобряешь каждого. Таблицу видят участники' },
  ];
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup">
      {opts.map((o) => (
        <button key={String(o.v)} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
          className={`rounded-[14px] border p-3 text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.98]
            ${value === o.v ? 'border-[#00B2FF]/60 bg-[#00B2FF]/[0.08]' : 'border-white/10 bg-[#141414]'}`}>
          <span className="flex items-center gap-1.5 text-[14px] font-semibold">
            {o.v ? <LockIcon /> : <GlobeIcon />}{o.title}
          </span>
          <span className="mt-1 block text-[12px] leading-snug text-[#8E8E93]">{o.text}</span>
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

export const inputCls =
  'h-12 w-full rounded-[14px] border border-white/10 bg-[#141414] px-4 text-[15px] text-white outline-none ' +
  'placeholder:text-[#5F6067] focus:border-[#00B2FF]/60';
export const primaryBtn =
  'login-press flex h-12 w-full items-center justify-center rounded-[14px] bg-[#00B2FF] text-[15px] font-semibold text-white disabled:opacity-50';
export const ghostBtn =
  'login-press flex h-12 w-full items-center justify-center rounded-[14px] text-[15px] font-semibold text-[#8E8E93]';
