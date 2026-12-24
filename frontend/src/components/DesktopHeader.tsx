'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getSiteUser, inTelegram, logout, SiteUser } from '@/lib/auth';
import { goLogin } from '@/lib/loginPrompt';
import { LangSwitch } from '@/components/LangSwitch';
import { useT } from '@/hooks/useT';
import type { Pair } from '@/lib/lang';

const LINKS: { label: Pair; path: string }[] = [
  { label: ['Главная', 'Home'], path: '/' },
  { label: ['Дейли', 'Daily'], path: '/daily' },
  { label: ['Турниры', 'Tournaments'], path: '/archive' },
  { label: ['Лидеры', 'Rankings'], path: '/leaderboard' },
  { label: ['Комнаты', 'Rooms'], path: '/rooms' },
  { label: ['Профиль', 'Profile'], path: '/profile' },
];

const HIDDEN = [/^\/login/, /^\/en(\/|$)/, /^\/auth\//, /^\/admin/];

// Верхнее меню для компьютера (от 1024px). На телефоне и в мини-аппе — нижняя панель Navigation.
export default function DesktopHeader() {
  const t = useT();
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
    <header className="sticky top-0 z-50 hidden border-b border-white/[0.06] font-onest backdrop-blur-xl lg:block bg-pc-base/85">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-8 px-8">
        <Link href="/" className="shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-pc-text">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Tennis Challenge" width={118} height={40} className="block h-10 w-auto" />
        </Link>
        <nav className="flex items-center gap-1">
          {LINKS.map((l) => (
            <Link key={l.path} href={l.path}
              className={`flex h-10 items-center rounded-full px-4 text-[15px] font-semibold leading-[20px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-pc-text ${active(l.path) ? 'bg-pc-chip text-pc-text' : 'text-pc-muted [@media(hover:hover)]:hover:bg-pc-surface-hover [@media(hover:hover)]:hover:text-pc-text active:bg-pc-surface-press'}`}>
              {t(...l.label)}
            </Link>
          ))}
        </nav>
        {site && <LangSwitch className="ml-auto" />}
        {site && !user && (
          <button type="button" onClick={goLogin}
            className="login-press -ml-4 flex h-10 items-center rounded-full bg-pc-lime px-5 text-[15px] font-bold leading-[20px] text-pc-on-accent outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-pc-text [@media(hover:hover)]:hover:bg-pc-lime-hover active:bg-pc-lime-press">
            {t('Войти', 'Sign in')}
          </button>
        )}
        {site && user && (
          <div className="-ml-4 flex items-center gap-3">
            {user.photo_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={user.photo_url} alt="" className="h-8 w-8 rounded-full object-cover" />
              : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-pc-chip text-[13px] font-bold text-pc-muted">{(user.first_name || '?').slice(0, 1)}</span>}
            <span className="text-[15px] font-semibold text-pc-text">{user.first_name}</span>
            <button type="button" onClick={() => { logout(); router.replace('/'); setUser(null); }}
              className="flex h-10 items-center rounded-full px-3 text-[14px] font-medium text-pc-muted outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-pc-text [@media(hover:hover)]:hover:bg-pc-surface-hover [@media(hover:hover)]:hover:text-pc-text active:bg-pc-surface-press">
              {t('Выйти', 'Sign out')}
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
