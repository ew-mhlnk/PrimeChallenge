'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarClock, CalendarDays, History, LogOut, Menu, Trophy, Users, BarChart3, DoorOpen, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { api, ApiError, getToken, setToken } from './api';
import { dropListView } from './useListView';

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

// Вход через переход: Telegram возвращает на эту же страницу с ?id=…&hash=…
// (всплывающее окно с колбэком у части браузеров не передаёт результат обратно).
function TelegramLoginButton() {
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
    ref.current.innerHTML = '';
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', botName);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-radius', '8');
    script.setAttribute('data-request-access', 'write');
    script.setAttribute('data-auth-url', `${window.location.origin}${window.location.pathname}`);
    ref.current.appendChild(script);
  }, [botName]);

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  return <div ref={ref} className="flex min-h-[48px] justify-center" />;
}

const NAV = [
  { href: '/admin/tournaments', label: 'Турниры', icon: Trophy },
  { href: '/admin/daily', label: 'Daily', icon: CalendarDays },
  { href: '/admin/schedule', label: 'Расписание', icon: CalendarClock },
  { href: '/admin/players', label: 'Игроки', icon: Users },
  { href: '/admin/stats', label: 'Статистика', icon: BarChart3 },
  { href: '/admin/predictions', label: 'Предсказания', icon: Sparkles },
  { href: '/admin/rooms', label: 'Комнаты', icon: DoorOpen },
  { href: '/admin/audit', label: 'Журнал правок', icon: History },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="grid gap-1">
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          onClick={onNavigate}
          className={cn(
            'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
            pathname.startsWith(href) ? 'bg-accent text-accent-foreground font-medium' : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
          )}
        >
          <Icon className="h-4 w-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<'loading' | 'login' | 'forbidden' | 'ok'>('loading');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Тема shadcn задана через класс .admin; всплывающие окна рендерятся в body, поэтому вешаем класс и туда.
  useEffect(() => {
    document.body.classList.add('admin');
    return () => document.body.classList.remove('admin');
  }, []);

  const inTournaments = usePathname().startsWith('/admin/tournaments');
  useEffect(() => {
    if (!inTournaments) dropListView();
  }, [inTournaments]);

  const loadMe = useCallback(async () => {
    try {
      setMe(await api<Me>('/me'));
      setState('ok');
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && !getToken()) setState('forbidden');
      else setState('login');
    }
  }, []);

  useEffect(() => {
    // Вернулись от Telegram с данными входа в адресе
    const params = new URLSearchParams(window.location.search);
    if (params.get('hash') && params.get('id') && params.get('auth_date')) {
      const user: Record<string, string | number> = {};
      params.forEach((v, k) => (user[k] = v));
      user.id = Number(user.id);
      user.auth_date = Number(user.auth_date);
      window.history.replaceState(null, '', window.location.pathname);
      onLogin(user as unknown as TelegramLoginUser);
      return;
    }
    loadMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onLogin = useCallback(
    async (user: TelegramLoginUser) => {
      setLoginError(null);
      try {
        const r = await api<{ token: string }>('/auth/telegram', { method: 'POST', body: user });
        setToken(r.token);
        await loadMe();
      } catch (e) {
        const msg = (e as Error).message;
        setLoginError(
          msg === 'Admins only'
            ? `У аккаунта с Telegram ID ${user.id} нет доступа. Этот ID должен быть в переменной ADMIN_IDS у backend.`
            : msg === 'Invalid Telegram login'
              ? 'Telegram не подтвердил вход, попробуй ещё раз'
              : `Не получилось войти: ${msg}`,
        );
        setState('login');
      }
    },
    [loadMe],
  );

  const logout = () => {
    setToken(null);
    setState('login');
  };

  if (state === 'loading') {
    return <div className="admin flex min-h-screen items-center justify-center text-muted-foreground">Загрузка…</div>;
  }

  if (state !== 'ok') {
    return (
      <div className="admin flex min-h-screen items-center justify-center p-4">
        <Card className="w-full max-w-sm">
          <CardHeader className="text-center">
            <CardTitle className="text-xl">PrimeChallenge Admin</CardTitle>
            <CardDescription>Вход для администраторов</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-center">
            {state === 'forbidden' && <p className="text-sm text-red-400">У этого аккаунта нет доступа к админке</p>}
            <TelegramLoginButton />
            {loginError && <p className="text-sm text-red-400">{loginError}</p>}
          </CardContent>
        </Card>
      </div>
    );
  }

  const userLabel = me?.username ? `@${me.username}` : me?.first_name || `ID ${me?.user_id}`;

  const sidebar = (
    <div className="flex h-full flex-col gap-6">
      <Link href="/admin/tournaments" className="flex items-center gap-2 px-3 font-semibold">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">PC</span>
        PrimeChallenge
      </Link>
      <NavLinks onNavigate={() => setMenuOpen(false)} />
      <div className="mt-auto flex items-center justify-between gap-2 border-t px-3 pt-4 text-sm">
        <span className="truncate text-muted-foreground">{userLabel}</span>
        {getToken() && (
          <Button variant="ghost" size="icon" onClick={logout} title="Выйти">
            <LogOut />
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="admin min-h-screen">
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r bg-card/40 p-4 lg:block">{sidebar}</aside>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur lg:hidden">
        <Button variant="ghost" size="icon" onClick={() => setMenuOpen(true)}>
          <Menu />
        </Button>
        <span className="font-semibold">PrimeChallenge Admin</span>
      </header>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-64 p-4">
          <SheetTitle className="sr-only">Меню</SheetTitle>
          {sidebar}
        </SheetContent>
      </Sheet>
      <main className="lg:pl-60">
        <div className="mx-auto max-w-[1600px] p-4 md:p-8">{children}</div>
      </main>
    </div>
  );
}
