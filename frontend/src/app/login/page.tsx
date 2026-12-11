'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { getSiteToken, saveSiteSession, SiteUser } from '@/lib/auth';

type Config = { telegram_bot: string; yandex_client_id: string };

function afterLogin(router: ReturnType<typeof useRouter>) {
  const next = sessionStorage.getItem('pc_login_next') || '/';
  sessionStorage.removeItem('pc_login_next');
  router.replace(next.startsWith('/login') ? '/' : next);
}

async function finish(path: string, body: unknown, router: ReturnType<typeof useRouter>) {
  const r = await fetch(`/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || 'Не получилось войти');
  saveSiteSession(data.token, data.user as SiteUser);
  afterLogin(router);
}

// Кнопка Telegram: вход через переход, Telegram возвращает на /login?id=…&hash=…
function TelegramButton({ bot }: { bot: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = '';
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-widget.js?22';
    s.async = true;
    s.setAttribute('data-telegram-login', bot);
    s.setAttribute('data-size', 'large');
    s.setAttribute('data-radius', '14');
    s.setAttribute('data-request-access', 'write');
    s.setAttribute('data-auth-url', `${window.location.origin}/login`);
    ref.current.appendChild(s);
  }, [bot]);
  return <div ref={ref} className="flex min-h-[48px] justify-center" />;
}

function YandexButton({ clientId }: { clientId: string }) {
  const go = () => {
    const state = crypto.getRandomValues(new Uint32Array(4)).join('-');
    sessionStorage.setItem('pc_yandex_state', state);
    const q = new URLSearchParams({
      response_type: 'code', client_id: clientId, state,
      redirect_uri: `${window.location.origin}/auth/yandex`,
    });
    window.location.href = `https://oauth.yandex.ru/authorize?${q}`;
  };
  return (
    <button type="button" onClick={go}
      className="flex h-12 w-full items-center justify-center gap-3 rounded-[14px] bg-white text-[15px] font-semibold text-black transition-transform duration-150 active:scale-[0.97]">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FC3F1D] text-[14px] font-bold text-white">Я</span>
      Войти с Яндекс ID
    </button>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [config, setConfig] = useState<Config | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (getSiteToken()) { afterLogin(router); return; }
    // Вернулись от Telegram с подписанными полями
    const p = new URLSearchParams(window.location.search);
    if (p.get('hash') && p.get('id') && p.get('auth_date')) {
      setBusy(true);
      const body = Object.fromEntries(p.entries());
      window.history.replaceState(null, '', '/login');
      finish('/auth/telegram', { ...body, id: Number(body.id), auth_date: Number(body.auth_date) }, router)
        .catch((e) => { toast.error((e as Error).message); setBusy(false); });
    }
    fetch('/api/auth/config').then((r) => r.json()).then(setConfig).catch(() => setConfig({ telegram_bot: '', yandex_client_id: '' }));
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#141414] px-6 py-16 text-white">
      <div className="w-full max-w-[400px]">
        <div className="mb-10 text-center">
          <span className="text-[13px] font-medium uppercase tracking-[0.18em] text-[#8E8E93]">Prime Bracket</span>
          <h1 className="mt-3 text-[34px] font-bold leading-[1.05] tracking-tight">
            Теннисный<br /><span className="text-[#00B2FF]">челлендж</span>
          </h1>
          <p className="mx-auto mt-4 max-w-[300px] text-[15px] leading-snug text-[#8E8E93]">
            Угадывай сетки турниров и победителей матчей, соревнуйся с друзьями
          </p>
        </div>

        <div className="rounded-[24px] border border-white/5 bg-[#1C1C1E] p-6">
          <p className="mb-5 text-center text-[15px] font-semibold">Войти или зарегистрироваться</p>
          {busy || !config ? (
            <div className="flex h-[112px] items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#00B2FF] border-t-transparent" />
            </div>
          ) : (
            <div className="grid gap-3">
              {config.telegram_bot && <TelegramButton bot={config.telegram_bot} />}
              {config.yandex_client_id && <YandexButton clientId={config.yandex_client_id} />}
              {!config.telegram_bot && !config.yandex_client_id && (
                <p className="text-center text-sm text-[#8E8E93]">Вход временно недоступен, попробуй позже</p>
              )}
            </div>
          )}
          <p className="mt-5 text-center text-[12px] leading-snug text-[#8E8E93]">
            Через Telegram попадёшь в тот же аккаунт, что и в боте: прогнозы и очки общие
          </p>
        </div>
      </div>
    </div>
  );
}
