'use client';

import { useEffect } from 'react';

// Нижняя шторка на телефоне / окно по центру на компьютере (тот же вид, что у окна входа)
export default function Sheet({ open, onClose, title, children }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center lg:items-center" role="dialog" aria-modal="true">
      <button type="button" aria-label="Закрыть" onClick={onClose} className="sheet-backdrop absolute inset-0 bg-black/60 backdrop-blur-[2px]" />
      <div className="sheet-panel relative w-full max-w-[440px] rounded-t-[28px] border border-white/[0.08] bg-[#1C1C1E] px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-6 text-white lg:rounded-[28px] lg:pb-6">
        <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-white/15 lg:hidden" />
        <h2 className="text-[20px] font-semibold tracking-[-0.01em]">{title}</h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export const inputCls =
  'h-12 w-full rounded-[14px] border border-white/10 bg-[#141414] px-4 text-[15px] text-white outline-none ' +
  'placeholder:text-[#5F6067] focus:border-[#00B2FF]/60';
export const primaryBtn =
  'login-press flex h-12 w-full items-center justify-center rounded-[14px] bg-[#00B2FF] text-[15px] font-semibold text-white disabled:opacity-50';
export const ghostBtn =
  'login-press flex h-12 w-full items-center justify-center rounded-[14px] text-[15px] font-semibold text-[#8E8E93]';
