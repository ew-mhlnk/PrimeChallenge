'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EmptyState } from '@/components/home/shared';
import { saveSiteSession, SiteUser } from '@/lib/auth';

// Сюда Яндекс возвращает после входа: ?code=…&state=…
export default function YandexCallback() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const code = p.get('code');
    const state = p.get('state');
    const expected = sessionStorage.getItem('pc_yandex_state');
    sessionStorage.removeItem('pc_yandex_state');
    if (p.get('error')) { setError('Вход через Яндекс отменён'); return; }
    if (!code || !state || state !== expected) { setError('Ссылка входа устарела, попробуй ещё раз'); return; }
    fetch('/api/auth/yandex', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.detail || 'Не получилось войти');
        saveSiteSession(data.token, data.user as SiteUser);
        const next = sessionStorage.getItem('pc_login_next') || '/';
        sessionStorage.removeItem('pc_login_next');
        router.replace(next);
      })
      .catch((e) => setError((e as Error).message));
  }, [router]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-pc-base px-6 font-onest text-pc-text">
      {error ? (
        <EmptyState bare text={error} action={{ label: 'Вернуться ко входу', href: '/login' }} />
      ) : (
        <span className="size-8 animate-spin rounded-full border-2 border-pc-chip border-t-pc-text" role="status" aria-label="Входим" />
      )}
    </div>
  );
}
