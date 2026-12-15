'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { getSiteToken, saveSiteSession, SiteUser } from '@/lib/auth';
import Faq from '@/components/Faq';
import { FAQ_EN, FAQ_RU } from '@/lib/seo';

export type Lang = 'ru' | 'en';

const T = {
  ru: {
    fail: 'Не получилось войти', tgLang: 'ru', tgDown: 'Telegram недоступен',
    tg: 'Войти через Telegram', ya: 'Войти с Яндекс ID',
    h1a: 'Теннисный', h1b: 'челлендж',
    lead: 'Прогнозы на теннис: угадывай сетки турниров ATP и WTA и победителей матчей, соревнуйся с друзьями',
    features: [
      { t: 'Сетки турниров', d: 'Заполни сетку Большого шлема или Мастерса до старта и набирай очки за каждый угаданный раунд' },
      { t: 'Матчи дня', d: 'Быстрые прогнозы на победителей сегодняшних матчей' },
      { t: 'Рейтинг', d: 'Таблица лидеров по турнирам и по сезону. Бесплатно и без ставок' },
    ],
    cardTitle: 'Войти или создать аккаунт', cardSub: 'Регистрация не нужна: первый вход создаст профиль',
    or: 'или', down: 'Вход временно недоступен, попробуй позже',
    note: 'Через Telegram попадёшь в тот же аккаунт, что и в боте: прогнозы и очки общие',
    rules: 'Правила игры', other: 'English', otherHref: '/en',
    faqTitle: 'Вопросы и ответы', faq: FAQ_RU,
  },
  en: {
    fail: 'Sign-in failed', tgLang: 'en', tgDown: 'Telegram is unavailable',
    tg: 'Sign in with Telegram', ya: 'Sign in with Yandex ID',
    h1a: 'Tennis', h1b: 'Challenge',
    lead: 'Tennis predictions: fill in ATP and WTA tournament brackets, pick match winners and compete with friends',
    features: [
      { t: 'Tournament brackets', d: 'Fill in a Grand Slam or Masters bracket before it starts and score for every correct round' },
      { t: 'Daily matches', d: 'Quick picks on the winners of today\'s matches' },
      { t: 'Leaderboard', d: 'Rankings per tournament and per season. Free, no betting' },
    ],
    cardTitle: 'Sign in or create an account', cardSub: 'No sign-up form: your first sign-in creates a profile',
    or: 'or', down: 'Sign-in is temporarily unavailable, please try later',
    note: 'Telegram sign-in uses the same account as our Telegram bot: picks and points are shared',
    rules: 'Rules', other: 'Русский', otherHref: '/login',
    faqTitle: 'FAQ', faq: FAQ_EN,
  },
} as const;
type Texts = (typeof T)[Lang];

type Config = { telegram_bot: string; telegram_bot_id?: string; yandex_client_id: string };

function afterLogin(router: ReturnType<typeof useRouter>) {
  const next = sessionStorage.getItem('pc_login_next') || '/';
  sessionStorage.removeItem('pc_login_next');
  router.replace(next.startsWith('/login') ? '/' : next);
}

async function finish(path: string, body: unknown, router: ReturnType<typeof useRouter>, fail: string) {
  const r = await fetch(`/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || fail);
  saveSiteSession(data.token, data.user as SiteUser);
  afterLogin(router);
}

type TgUser = Record<string, string | number>;
type TgLogin = { auth: (o: { bot_id: string; request_access?: string; lang?: string }, cb: (u: TgUser | false) => void) => void };

// Скрипт Telegram грузим один раз; он даёт window.Telegram.Login
function loadTelegramLogin(down: string): Promise<TgLogin> {
  const w = window as unknown as { Telegram?: { Login?: TgLogin } };
  if (w.Telegram?.Login) return Promise.resolve(w.Telegram.Login);
  return new Promise((resolve, reject) => {
    let s = document.getElementById('tg-login-js') as HTMLScriptElement | null;
    if (!s) {
      s = document.createElement('script');
      s.id = 'tg-login-js';
      s.src = 'https://telegram.org/js/telegram-widget.js?22';
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener('load', () => (w.Telegram?.Login ? resolve(w.Telegram.Login) : reject(new Error(down))));
    s.addEventListener('error', () => reject(new Error(down)));
  });
}

const TgIcon = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
    <path d="M9.78 15.27 9.6 19.1c.36 0 .52-.16.71-.35l1.7-1.63 3.53 2.58c.65.36 1.11.17 1.29-.6l2.33-10.94c.21-.97-.35-1.35-.98-1.11L4.5 12.37c-.94.36-.92.89-.16 1.12l3.5 1.09 8.12-5.12c.38-.25.73-.11.44.14l-6.62 5.67Z" />
  </svg>
);

// Своя кнопка Telegram: окно входа Telegram, ответ сразу отправляем на сервер
function TelegramButton({ botId, onUser, t }: { botId: string; onUser: (u: TgUser) => void; t: Texts }) {
  useEffect(() => { loadTelegramLogin(t.tgDown).catch(() => {}); }, [t.tgDown]);
  const go = () => {
    // На телефоне и во встроенных браузерах (Telegram, Instagram) всплывающее окно входа
    // не открывается или не может вернуть ответ. Там уходим на страницу Telegram и возвращаемся
    // на /login с #tgAuthResult=… (страница, откуда пришли, уже лежит в sessionStorage).
    if (window.matchMedia('(pointer: coarse)').matches) {
      const origin = window.location.origin;
      const q = new URLSearchParams({ bot_id: botId, origin, request_access: 'write', lang: t.tgLang, return_to: `${origin}/login` });
      window.location.href = `https://oauth.telegram.org/auth?${q}`;
      return;
    }
    loadTelegramLogin(t.tgDown)
      .then((tg) => tg.auth({ bot_id: botId, request_access: 'write', lang: t.tgLang }, (u) => { if (u) onUser(u); }))
      .catch((e) => toast.error((e as Error).message));
  };
  return (
    <button type="button" onClick={go}
      className="login-press login-tg flex h-12 w-full items-center justify-center gap-2.5 rounded-[14px] bg-[#2AABEE] text-[15px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1C1C1E]">
      <TgIcon className="h-[22px] w-[22px]" />
      {t.tg}
    </button>
  );
}

// Запасной вариант, если id бота неизвестен: стандартный виджет с возвратом на /login?id=…&hash=…
function TelegramWidget({ bot }: { bot: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-widget.js?22';
    s.async = true;
    s.setAttribute('data-telegram-login', bot);
    s.setAttribute('data-size', 'large');
    s.setAttribute('data-radius', '14');
    s.setAttribute('data-request-access', 'write');
    s.setAttribute('data-auth-url', `${window.location.origin}/login`);
    el.appendChild(s);
    return () => { el.innerHTML = ''; };
  }, [bot]);
  return <div ref={ref} className="flex h-12 items-center justify-center overflow-hidden" />;
}

function YandexButton({ clientId, t }: { clientId: string; t: Texts }) {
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
      className="login-press login-yandex flex h-12 w-full items-center justify-center gap-2.5 rounded-[14px] bg-white text-[15px] font-semibold text-black outline-none focus-visible:ring-2 focus-visible:ring-[#00B2FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1C1C1E]">
      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#FC3F1D] text-[13px] font-bold leading-none text-white">Я</span>
      {t.ya}
    </button>
  );
}

// Корт сверху в тонких линиях: декоративный фон героя
function Court({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 780" fill="none" aria-hidden className={className}>
      <g stroke="currentColor" strokeWidth="2">
        <rect x="1" y="1" width="358" height="778" rx="2" />
        <line x1="45" y1="1" x2="45" y2="779" />
        <line x1="315" y1="1" x2="315" y2="779" />
        <line x1="45" y1="210" x2="315" y2="210" />
        <line x1="45" y1="570" x2="315" y2="570" />
        <line x1="180" y1="210" x2="180" y2="570" />
        <line x1="180" y1="1" x2="180" y2="14" />
        <line x1="180" y1="766" x2="180" y2="779" />
      </g>
      <line x1="-14" y1="390" x2="374" y2="390" stroke="currentColor" strokeWidth="3" strokeDasharray="2 5" />
    </svg>
  );
}

function Hero({ t }: { t: Texts }) {
  return (
    <div>
      <div className="login-rise flex items-center gap-2" style={{ ['--d' as string]: '0ms' }}>
        <span className="relative flex h-2 w-2">
          <span className="absolute inset-0 rounded-full bg-[#00B2FF]" />
          <span className="absolute -inset-1 rounded-full bg-[#00B2FF]/25" />
        </span>
        <span className="text-[12px] font-semibold uppercase tracking-[0.2em] text-[#8E8E93]">Prime Bracket</span>
      </div>
      <h1 className="login-rise mt-5 text-[40px] font-bold leading-[0.98] tracking-[-0.03em] lg:text-[64px]"
        style={{ ['--d' as string]: '50ms' }}>
        {t.h1a}<br />
        <span className="bg-gradient-to-r from-[#00B2FF] to-[#7FD8FF] bg-clip-text text-transparent">{t.h1b}</span>
      </h1>
      <p className="login-rise mt-5 max-w-[420px] text-balance text-[16px] leading-[1.45] text-[#A1A1A6] lg:text-[18px]"
        style={{ ['--d' as string]: '110ms' }}>
        {t.lead}
      </p>
      <ul className="mt-10 hidden max-w-[440px] gap-5 lg:grid">
        {t.features.map((f, i) => (
          <li key={f.t} className="login-rise flex gap-4" style={{ ['--d' as string]: `${170 + i * 45 + (i > 1 ? 10 : 0)}ms` }}>
            <span className="mt-[3px] flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#00B2FF]/30 bg-[#00B2FF]/10 text-[12px] font-semibold tabular-nums text-[#00B2FF]">
              {i + 1}
            </span>
            <div>
              <p className="text-[15px] font-semibold text-white">{f.t}</p>
              <p className="mt-0.5 text-[14px] leading-snug text-[#8E8E93]">{f.d}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function LoginScreen({ lang }: { lang: Lang }) {
  const t = T[lang];
  const router = useRouter();
  const [config, setConfig] = useState<Config | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (getSiteToken()) { afterLogin(router); return; }
    // Вернулись со страницы Telegram: ответ в #tgAuthResult=<base64 JSON>
    const hash = window.location.hash.match(/tgAuthResult=([^&]+)/);
    if (hash) {
      window.history.replaceState(null, '', '/login');
      try {
        const b64 = hash[1].replace(/-/g, '+').replace(/_/g, '/');
        const json = decodeURIComponent(escape(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))));
        const u = JSON.parse(json) as TgUser | false;
        if (u) {
          setBusy(true);
          finish('/auth/telegram', { ...u, id: Number(u.id), auth_date: Number(u.auth_date) }, router, T[lang].fail)
            .catch((e) => { toast.error((e as Error).message); setBusy(false); });
        }
      } catch { toast.error(T[lang].fail); }
    }
    // Вернулись от Telegram с подписанными полями
    const p = new URLSearchParams(window.location.search);
    if (p.get('hash') && p.get('id') && p.get('auth_date')) {
      setBusy(true);
      const body = Object.fromEntries(p.entries());
      window.history.replaceState(null, '', '/login');
      finish('/auth/telegram', { ...body, id: Number(body.id), auth_date: Number(body.auth_date) }, router, T[lang].fail)
        .catch((e) => { toast.error((e as Error).message); setBusy(false); });
    }
    fetch('/api/auth/config').then((r) => r.json()).then(setConfig).catch(() => setConfig({ telegram_bot: '', yandex_client_id: '' }));
  }, [router, lang]);

  const onTelegram = (u: TgUser) => {
    setBusy(true);
    finish('/auth/telegram', { ...u, id: Number(u.id), auth_date: Number(u.auth_date) }, router, t.fail)
      .catch((e) => { toast.error((e as Error).message); setBusy(false); });
  };

  const loading = busy || !config;
  const none = config && !config.telegram_bot && !config.telegram_bot_id && !config.yandex_client_id;

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-[#0E0E0F] text-white">
      {/* Фон: свечение и корт */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-[#00B2FF]/[0.10] blur-[120px] lg:left-[30%]" />
        <div className="login-court absolute left-1/2 top-[-120px] w-[340px] -translate-x-1/2 [perspective:900px] lg:left-auto lg:right-[-60px] lg:top-1/2 lg:w-[520px] lg:-translate-x-0 lg:-translate-y-1/2">
          <Court className="w-full text-white/[0.06] [transform:rotateX(52deg)_rotateZ(-18deg)] lg:text-white/[0.07]" />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#0E0E0F] to-transparent" />
      </div>

      <main className="relative mx-auto grid min-h-[100dvh] w-full max-w-[1120px] items-center gap-10 px-6 pb-[max(40px,env(safe-area-inset-bottom))] pt-[max(48px,env(safe-area-inset-top))] lg:grid-cols-[1.15fr_1fr] lg:gap-20 lg:px-12">
        <Hero t={t} />

        <section className="login-rise w-full max-w-[420px] justify-self-center lg:justify-self-end"
          style={{ ['--d' as string]: '160ms' }}>
          <div className="rounded-[28px] border border-white/[0.07] bg-[#1C1C1E]/80 p-6 shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_30px_80px_-20px_rgba(0,0,0,0.6)] backdrop-blur-xl lg:p-8">
            <h2 className="text-[20px] font-semibold tracking-[-0.01em]">{t.cardTitle}</h2>
            <p className="mt-1.5 text-balance text-[14px] leading-snug text-[#8E8E93]">{t.cardSub}</p>

            <div className="mt-6">
              {loading ? (
                <div className="grid gap-3" aria-busy>
                  <div className="h-12 animate-pulse rounded-[14px] bg-white/[0.06]" />
                  <div className="h-12 animate-pulse rounded-[14px] bg-white/[0.06]" />
                </div>
              ) : none ? (
                <p className="rounded-[14px] bg-white/[0.04] px-4 py-3.5 text-center text-[14px] text-[#8E8E93]">
                  {t.down}
                </p>
              ) : (
                <div className="grid gap-3">
                  {config.telegram_bot_id
                    ? <TelegramButton botId={config.telegram_bot_id} onUser={onTelegram} t={t} />
                    : config.telegram_bot && <TelegramWidget bot={config.telegram_bot} />}
                  {(config.telegram_bot_id || config.telegram_bot) && config.yandex_client_id && (
                    <div className="flex items-center gap-3 py-0.5 text-[12px] text-[#636366]">
                      <span className="h-px flex-1 bg-white/[0.08]" />{t.or}<span className="h-px flex-1 bg-white/[0.08]" />
                    </div>
                  )}
                  {config.yandex_client_id && <YandexButton clientId={config.yandex_client_id} t={t} />}
                </div>
              )}
            </div>

            <div className="mt-6 flex gap-3 rounded-[16px] bg-[#00B2FF]/[0.07] p-3.5">
              <TgIcon className="mt-px h-[18px] w-[18px] shrink-0 text-[#00B2FF]" />
              <p className="text-[13px] leading-snug text-[#C7C7CC]">
                {t.note}
              </p>
            </div>
          </div>
          <p className="mt-5 flex justify-center gap-5 text-[12px] text-[#636366]">
            <a href="/rules" className="transition-colors duration-200 hover:text-[#8E8E93]">{t.rules}</a>
            <a href={t.otherHref} hrefLang={lang === 'ru' ? 'en' : 'ru'} className="transition-colors duration-200 hover:text-[#8E8E93]">{t.other}</a>
          </p>
        </section>
      </main>
      <div className="relative"><Faq title={t.faqTitle} items={t.faq} /></div>
    </div>
  );
}
