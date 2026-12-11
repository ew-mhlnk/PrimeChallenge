'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getSiteToken, inTelegram } from '@/lib/auth';

// Кого пускаем без входа: страница входа, ответ Яндекса, правила и админка (у неё свой вход).
const PUBLIC = [/^\/login/, /^\/en(\/|$)/, /^\/auth\//, /^\/rules/, /^\/admin/];

// В Telegram вход автоматический (initData). В браузере без входа — на страницу входа.
export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const isPublic = PUBLIC.some((r) => r.test(pathname));
  // Первый рендер одинаковый на сервере и в браузере (иначе React ругается на гидратацию), решаем в эффекте
  const [ok, setOk] = useState(isPublic);

  useEffect(() => {
    if (isPublic || getSiteToken() || inTelegram()) { setOk(true); return; }
    // Скрипт Telegram грузится асинхронно: даём ему чуть времени, прежде чем решить, что это браузер
    let tries = 0;
    const t = setInterval(() => {
      tries += 1;
      if (inTelegram() || getSiteToken()) { clearInterval(t); setOk(true); return; }
      if (tries >= 8) {
        clearInterval(t);
        sessionStorage.setItem('pc_login_next', pathname);
        router.replace('/login');
      }
    }, 100);
    return () => clearInterval(t);
  }, [isPublic, pathname, router]);

  if (!ok) return <div className="min-h-screen bg-[#141414]" />;
  return <>{children}</>;
}
