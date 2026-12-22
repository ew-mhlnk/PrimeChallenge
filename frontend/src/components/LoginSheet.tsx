'use client';

import { useEffect, useState } from 'react';
import { ghostBtn, primaryBtn } from '@/components/rooms/Sheet';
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
      <button type="button" aria-label="Закрыть" onClick={() => setReason(null)} className="sheet-backdrop absolute inset-0 bg-pc-base/80" />
      <div className="sheet-panel relative w-full max-w-[440px] rounded-t-[28px] bg-pc-surface px-6 font-onest pb-[max(24px,env(safe-area-inset-bottom))] pt-6 text-pc-text shadow-[0_0_0_1px_rgba(190,215,255,0.12)] lg:rounded-[28px] lg:pb-6">
        <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-pc-chip-hover lg:hidden" />
        <h2 id="login-sheet-title" className="text-[20px] font-bold leading-[26px] tracking-[-0.01em]">Войди, чтобы участвовать</h2>
        <p className="mt-2 text-pretty text-[16px] leading-[24px] text-pc-muted">
          {reason || 'Прогнозы сохраняются в твоём профиле и попадают в рейтинг.'} Вход через Telegram или Яндекс ID, регистрация не нужна.
        </p>
        <div className="mt-6 grid gap-2.5">
          <button type="button" onClick={goLogin}
            className={primaryBtn}>
            Войти
          </button>
          <button type="button" onClick={() => setReason(null)}
            className={ghostBtn}>
            Пока посмотрю
          </button>
        </div>
      </div>
    </div>
  );
}
