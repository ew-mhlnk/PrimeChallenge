'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getSiteToken, inTelegram } from '@/lib/auth';
import { loginPage } from '@/lib/loginPrompt';

// Всё открыто без входа: гость смотрит турниры, сетки и рейтинг, а при попытке сделать прогноз
// видит окно входа (lib/loginPrompt.ts). Без входа нельзя только в профиль.
const PRIVATE = [/^\/profile/];

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const isPrivate = PRIVATE.some((r) => r.test(pathname));
  // Первый рендер одинаковый на сервере и в браузере (иначе React ругается на гидратацию), решаем в эффекте
  const [ok, setOk] = useState(!isPrivate);

  useEffect(() => {
    if (!isPrivate || getSiteToken() || inTelegram()) { setOk(true); return; }
    // Скрипт Telegram грузится асинхронно: даём ему чуть времени, прежде чем решить, что это браузер
    let tries = 0;
    const t = setInterval(() => {
      tries += 1;
      if (inTelegram() || getSiteToken()) { clearInterval(t); setOk(true); return; }
      if (tries >= 8) {
        clearInterval(t);
        sessionStorage.setItem('pc_login_next', pathname);
        router.replace(loginPage());
      }
    }, 100);
    return () => clearInterval(t);
  }, [isPrivate, pathname, router]);

  if (!ok) return <div className="min-h-screen bg-pc-base" />;
  return <>{children}</>;
}
