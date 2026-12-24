'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EmptyState } from '@/components/home/shared';
import { saveSiteSession, SiteUser } from '@/lib/auth';
import { tr } from '@/lib/lang';
import { loginPage } from '@/lib/loginPrompt';
import { serverText } from '@/lib/serverText';
import { useT } from '@/hooks/useT';

// Сюда Яндекс возвращает после входа: ?code=…&state=…
export default function YandexCallback() {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const code = p.get('code');
    const state = p.get('state');
    const expected = sessionStorage.getItem('pc_yandex_state');
    sessionStorage.removeItem('pc_yandex_state');
    if (p.get('error')) { setError(tr('Вход через Яндекс отменён', 'Yandex sign-in was cancelled')); return; }
    if (!code || !state || state !== expected) { setError(tr('Ссылка входа устарела, попробуй ещё раз', 'This sign-in link has expired, please try again')); return; }
    fetch('/api/auth/yandex', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.detail ? serverText(data.detail) : tr('Не получилось войти', 'Sign-in failed'));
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
        <EmptyState bare text={error} action={{ label: t('Вернуться ко входу', 'Back to sign-in'), href: loginPage() }} />
      ) : (
        <span className="size-8 animate-spin rounded-full border-2 border-pc-chip border-t-pc-text" role="status" aria-label={t('Входим', 'Signing in')} />
      )}
    </div>
  );
}
