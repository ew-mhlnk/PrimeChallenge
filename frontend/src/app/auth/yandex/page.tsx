'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#141414] px-6 text-white">
      {error ? (
        <>
          <p className="text-center text-[15px]">{error}</p>
          <Link href="/login" className="text-[15px] font-semibold text-[#00B2FF]">Вернуться ко входу</Link>
        </>
      ) : (
        <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#00B2FF] border-t-transparent" />
      )}
    </div>
  );
}
