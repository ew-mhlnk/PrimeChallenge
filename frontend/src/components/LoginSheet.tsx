'use client';

import { useEffect, useState } from 'react';
import { goLogin, onAskLogin } from '@/lib/loginPrompt';

// Окно «Войди, чтобы участвовать»: снизу на телефоне, по центру на компьютере.
export default function LoginSheet() {
  const [reason, setReason] = useState<string | null>(null);
  const open = reason !== null;

  useEffect(() => onAskLogin((r) => setReason(r)), []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setReason(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center lg:items-center" role="dialog" aria-modal="true" aria-labelledby="login-sheet-title">
      <button type="button" aria-label="Закрыть" onClick={() => setReason(null)} className="sheet-backdrop absolute inset-0 bg-black/60 backdrop-blur-[2px]" />
      <div className="sheet-panel relative w-full max-w-[440px] rounded-t-[28px] border border-white/[0.08] bg-[#1C1C1E] px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-6 text-white shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] lg:rounded-[28px] lg:pb-6">
        <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-white/15 lg:hidden" />
        <h2 id="login-sheet-title" className="text-[20px] font-semibold tracking-[-0.01em]">Войди, чтобы участвовать</h2>
        <p className="mt-2 text-[14px] leading-snug text-[#A1A1A6]">
          {reason || 'Прогнозы сохраняются в твоём профиле и попадают в рейтинг.'} Вход через Telegram или Яндекс ID, регистрация не нужна.
        </p>
        <div className="mt-6 grid gap-2.5">
          <button type="button" onClick={goLogin}
            className="login-press flex h-12 items-center justify-center rounded-[14px] bg-[#00B2FF] text-[15px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-white/70">
            Войти
          </button>
          <button type="button" onClick={() => setReason(null)}
            className="login-press flex h-12 items-center justify-center rounded-[14px] text-[15px] font-semibold text-[#8E8E93] outline-none focus-visible:ring-2 focus-visible:ring-white/30">
            Пока посмотрю
          </button>
        </div>
      </div>
    </div>
  );
}
