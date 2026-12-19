'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getSiteUser, inTelegram, logout, SiteUser } from '@/lib/auth';
import { goLogin } from '@/lib/loginPrompt';

const LINKS = [
  { label: 'Главная', path: '/' },
  { label: 'Дейли', path: '/daily' },
  { label: 'Турниры', path: '/archive' },
  { label: 'Лидеры', path: '/leaderboard' },
  { label: 'Комнаты', path: '/rooms' },
  { label: 'Профиль', path: '/profile' },
];

const HIDDEN = [/^\/login/, /^\/en(\/|$)/, /^\/auth\//, /^\/admin/];

// Верхнее меню для компьютера (от 1024px). На телефоне и в мини-аппе — нижняя панель Navigation.
export default function DesktopHeader() {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const [user, setUser] = useState<SiteUser | null>(null);
  const [site, setSite] = useState(false);

  useEffect(() => {
    setUser(getSiteUser());
    setSite(!inTelegram());
  }, [pathname]);

  if (HIDDEN.some((r) => r.test(pathname))) return null;
  const active = (p: string) => (p === '/' ? pathname === '/' : pathname.startsWith(p));

  return (
    <header className={`sticky top-0 z-50 hidden border-b border-white/5 backdrop-blur-xl lg:block ${pathname === '/' ? 'bg-[#0B0E14]/85' : 'bg-[#141414]/85'}`}>
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-8 px-8">
        <Link href="/" className="text-[15px] font-bold tracking-tight text-white">
          Prime <span className="text-[#00B2FF]">Bracket</span>
        </Link>
        <nav className="flex items-center gap-1">
          {LINKS.map((l) => (
            <Link key={l.path} href={l.path}
              className={`rounded-full px-4 py-2 text-[14px] font-semibold transition-colors duration-150 ${active(l.path) ? 'bg-[#2C2C2E] text-white' : 'text-[#8E8E93] hover:text-white'}`}>
              {l.label}
            </Link>
          ))}
        </nav>
        {site && !user && (
          <button type="button" onClick={goLogin}
            className="login-press ml-auto rounded-full bg-[#00B2FF] px-5 py-2 text-[14px] font-semibold text-white">
            Войти
          </button>
        )}
        {site && user && (
          <div className="ml-auto flex items-center gap-3">
            {user.photo_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={user.photo_url} alt="" className="h-8 w-8 rounded-full object-cover" />
              : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2C2C2E] text-[13px] font-bold">{(user.first_name || '?').slice(0, 1)}</span>}
            <span className="text-[14px] font-semibold">{user.first_name}</span>
            <button type="button" onClick={() => { logout(); router.replace('/'); setUser(null); }}
              className="rounded-full px-3 py-1.5 text-[13px] text-[#8E8E93] transition-colors duration-150 hover:text-white">
              Выйти
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
