'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { getSiteToken, saveSiteSession, SiteUser } from '@/lib/auth';
import Faq from '@/components/Faq';
import { FAQ_EN, FAQ_RU } from '@/lib/seo';
import { BTN_CHIP, BTN_LIME, SURFACE, TEXT_LINK } from '@/components/home/shared';
import { Lang, setLang } from '@/lib/lang';
import { serverText } from '@/lib/serverText';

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
    down: 'Вход временно недоступен, попробуй позже',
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
    down: 'Sign-in is temporarily unavailable, please try later',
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
  router.replace(/^\/(login|en)(\/|$)/.test(next) ? '/' : next);
}

async function finish(path: string, body: unknown, router: ReturnType<typeof useRouter>, fail: string) {
  const r = await fetch(`/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail ? serverText(data.detail) : fail);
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
    if (t.tgLang === 'en') setLang('en');  // кто вошёл с английской страницы, дальше видит английский
    // На телефоне и во встроенных браузерах (Telegram, Instagram) всплывающее окно входа
    // не открывается или не может вернуть ответ. Там уходим на страницу Telegram и возвращаемся
    // на ту же страницу с #tgAuthResult=… (страница, откуда пришли, уже лежит в sessionStorage).
    if (window.matchMedia('(pointer: coarse)').matches) {
      const origin = window.location.origin;
      const q = new URLSearchParams({ bot_id: botId, origin, request_access: 'write', lang: t.tgLang, return_to: `${origin}${window.location.pathname}` });
      window.location.href = `https://oauth.telegram.org/auth?${q}`;
      return;
    }
    loadTelegramLogin(t.tgDown)
      .then((tg) => tg.auth({ bot_id: botId, request_access: 'write', lang: t.tgLang }, (u) => { if (u) onUser(u); }))
      .catch((e) => toast.error((e as Error).message));
  };
  return (
    <button type="button" onClick={go}
      className={`login-press flex h-12 w-full items-center justify-center gap-2 rounded-full text-[17px] font-bold leading-[22px] ${BTN_LIME}`}>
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
    s.setAttribute('data-radius', '24');
    s.setAttribute('data-request-access', 'write');
    s.setAttribute('data-auth-url', window.location.origin + window.location.pathname);
    el.appendChild(s);
    return () => { el.innerHTML = ''; };
  }, [bot]);
  return <div ref={ref} className="flex h-12 items-center justify-center overflow-hidden" />;
}

function YandexButton({ clientId, t }: { clientId: string; t: Texts }) {
  const go = () => {
    if (t.tgLang === 'en') setLang('en');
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
      className={`login-press flex h-12 w-full items-center justify-center gap-2 rounded-full text-[17px] font-semibold leading-[22px] ${BTN_CHIP}`}>
      <span aria-hidden className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#FC3F1D] text-[13px] font-bold leading-none text-pc-text">Я</span>
      {t.ya}
    </button>
  );
}

function Hero({ t }: { t: Texts }) {
  return (
    <div className="min-w-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="Tennis Challenge" width={141} height={48} className="login-rise block h-12 w-auto" style={{ ['--d' as string]: '0ms' }} />
      <h1 className="login-rise mt-6 text-balance text-[34px] font-bold leading-[40px] tracking-[-0.02em] text-pc-text md:text-[44px] md:leading-[48px] lg:mt-8 lg:text-[56px] lg:leading-[60px]"
        style={{ ['--d' as string]: '40ms' }}>
        {t.h1a} {t.h1b}
      </h1>
      <p className="login-rise mt-4 max-w-[480px] text-pretty text-[16px] leading-[24px] text-pc-muted lg:mt-5 lg:text-[17px] lg:leading-[26px]"
        style={{ ['--d' as string]: '80ms' }}>
        {t.lead}
      </p>
      <ol className="login-rise mt-10 hidden max-w-[480px] lg:block" style={{ ['--d' as string]: '120ms' }}>
        {t.features.map((f, i) => (
          <li key={f.t} className="flex gap-4 border-t border-pc-stroke py-4">
            <span className="w-5 shrink-0 text-[15px] font-semibold leading-[20px] tabular-nums text-pc-lime">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-[17px] font-semibold leading-[22px] text-pc-text">{f.t}</p>
              <p className="mt-1 text-pretty text-[15px] leading-[20px] text-pc-muted">{f.d}</p>
            </div>
          </li>
        ))}
      </ol>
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
      window.history.replaceState(null, '', window.location.pathname);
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
      window.history.replaceState(null, '', window.location.pathname);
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
    <div className="min-h-[100dvh] bg-pc-base font-onest text-pc-text">
      <main className="mx-auto grid min-h-[100dvh] w-full max-w-[720px] content-center gap-10 px-4 pb-[max(40px,env(safe-area-inset-bottom))] pt-[max(40px,env(safe-area-inset-top))] md:px-6 lg:max-w-[1280px] lg:grid-cols-12 lg:items-center lg:gap-6 lg:px-8">
        <div className="lg:col-span-6"><Hero t={t} /></div>

        <section className="login-rise w-full lg:col-span-5 lg:col-start-8" style={{ ['--d' as string]: '100ms' }}>
          <div className={`rounded-[24px] p-6 lg:p-8 ${SURFACE}`}>
            <h2 className="text-balance text-[20px] font-bold leading-[26px] tracking-[-0.01em]">{t.cardTitle}</h2>
            <p className="mt-2 text-pretty text-[15px] leading-[20px] text-pc-muted">{t.cardSub}</p>

            <div className="mt-6">
              {loading ? (
                <div className="grid gap-3" aria-busy>
                  <div className="h-12 animate-pulse rounded-full bg-pc-chip" />
                  <div className="h-12 animate-pulse rounded-full bg-pc-chip" />
                </div>
              ) : none ? (
                <p className="rounded-[16px] bg-pc-chip px-4 py-3.5 text-center text-[15px] leading-[20px] text-pc-muted">
                  {t.down}
                </p>
              ) : (
                <div className="grid gap-3">
                  {config.telegram_bot_id
                    ? <TelegramButton botId={config.telegram_bot_id} onUser={onTelegram} t={t} />
                    : config.telegram_bot && <TelegramWidget bot={config.telegram_bot} />}
                  {config.yandex_client_id && <YandexButton clientId={config.yandex_client_id} t={t} />}
                </div>
              )}
            </div>

            <p className="mt-5 text-pretty text-[13px] leading-[18px] text-pc-muted/80">{t.note}</p>
          </div>
          <nav className="mt-4 flex justify-center gap-2 text-[13px] leading-[18px]">
            <a href="/rules" className={`flex h-11 items-center rounded-full px-3 ${TEXT_LINK}`}>{t.rules}</a>
            <a href={t.otherHref} onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')} hrefLang={lang === 'ru' ? 'en' : 'ru'} className={`flex h-11 items-center rounded-full px-3 ${TEXT_LINK}`}>{t.other}</a>
          </nav>
        </section>
      </main>
      <Faq title={t.faqTitle} items={t.faq} />
    </div>
  );
}
