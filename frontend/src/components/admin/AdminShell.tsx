'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, getToken, setToken } from './api';

type Me = { user_id: number; first_name: string | null; username: string | null };

type TelegramLoginUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
};

function TelegramLoginButton({ onLogin }: { onLogin: (u: TelegramLoginUser) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [botName, setBotName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ bot_username: string }>('/auth/config')
      .then((r) => setBotName(r.bot_username))
      .catch(() => setError('Не удалось получить имя бота'));
  }, []);

  useEffect(() => {
    if (!botName || !ref.current) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).onTelegramAdminAuth = (user: TelegramLoginUser) => onLogin(user);
    ref.current.innerHTML = '';
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', botName);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-radius', '8');
    script.setAttribute('data-request-access', 'write');
    script.setAttribute('data-onauth', 'onTelegramAdminAuth(user)');
    ref.current.appendChild(script);
  }, [botName, onLogin]);

  if (error) return <p className="text-red-400 text-sm">{error}</p>;
  return <div ref={ref} className="min-h-[48px]" />;
}

const NAV = [
  { href: '/admin/tournaments', label: 'Турниры' },
  { href: '/admin/players', label: 'Игроки' },
  { href: '/admin/audit', label: 'Журнал' },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<'loading' | 'login' | 'forbidden' | 'ok'>('loading');
  const [loginError, setLoginError] = useState<string | null>(null);

  const loadMe = useCallback(async () => {
    try {
      const m = await api<Me>('/me');
      setMe(m);
      setState('ok');
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && !getToken()) setState('forbidden');
      else setState('login');
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const onLogin = useCallback(
    async (user: TelegramLoginUser) => {
      setLoginError(null);
      try {
        const r = await api<{ token: string }>('/auth/telegram', { method: 'POST', body: user });
        setToken(r.token);
        await loadMe();
      } catch (e) {
        setLoginError(e instanceof ApiError && e.status === 403 ? 'У этого аккаунта нет доступа к админке' : 'Не получилось войти');
      }
    },
    [loadMe],
  );

  if (state === 'loading') {
    return <div className="min-h-screen flex items-center justify-center text-gray-400">Загрузка…</div>;
  }

  if (state !== 'ok') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-semibold">Админка PrimeChallenge</h1>
        {state === 'forbidden' && <p className="text-red-400">У этого аккаунта нет доступа к админке</p>}
        <p className="text-gray-400 text-sm">Войди через Telegram</p>
        <TelegramLoginButton onLogin={onLogin} />
        {loginError && <p className="text-red-400 text-sm">{loginError}</p>}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#141414] text-white">
      <header className="sticky top-0 z-20 bg-[#1c1c1e] border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 py-2 min-h-14 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/admin/tournaments" className="font-semibold whitespace-nowrap">
            PC Admin
          </Link>
          <nav className="flex gap-1 overflow-x-auto order-3 w-full sm:order-none sm:w-auto">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap ${
                  pathname.startsWith(n.href) ? 'bg-white/15 text-white' : 'text-gray-400 hover:text-white'
                }`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm text-gray-400">
            <span className="hidden sm:inline">{me?.username ? `@${me.username}` : me?.first_name}</span>
            {getToken() && (
              <button
                className="hover:text-white"
                onClick={() => {
                  setToken(null);
                  setState('login');
                }}
              >
                Выйти
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
