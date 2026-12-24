'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MotionConfig } from 'framer-motion';
import { useApi } from '@/hooks/useApi';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { ProfileStats } from '@/types';
import { getSiteUser, inTelegram, logout, SiteUser } from '@/lib/auth';
import { Achievements, HistoryRow, TrophyShelf, useCabinet } from '@/components/profile/Cabinet';
import { Dashboard } from '@/components/profile/Dashboard';
import { plural } from '@/lib/plural';
import { BTN_CHIP, CARD_LINK, EmptyState, SectionHead, SURFACE } from '@/components/home/shared';
import type { Pair } from '@/lib/lang';
import { locale, monthOf } from '@/lib/dates';
import { tournamentName } from '@/lib/names';
import { LangSwitch } from '@/components/LangSwitch';
import { useT } from '@/hooks/useT';

// Профиль: имя и главные цифры, дашборд статистики, трофеи, достижения, история турниров.

const TAGS: Pair[] = [['Все', 'All'], ['ATP', 'ATP'], ['WTA', 'WTA'], ['ТБШ', 'SLAM']];
const HISTORY_SHORT = 8;

const Kpi = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0">
    <dt className="text-[13px] font-medium leading-[18px] text-pc-muted">{label}</dt>
    <dd className="mt-0.5 text-[28px] font-bold leading-[34px] tracking-[-0.02em] lg:text-[40px] lg:leading-[46px]">{value}</dd>
  </div>
);

function History({ rows }: { rows: HistoryRow[] }) {
  const t = useT();
  const { impact } = useHapticFeedback();
  const [tag, setTag] = useState('Все');
  const [all, setAll] = useState(false);
  const list = rows.filter((h) => tag === 'Все' || (h.tag || 'ATP') === tag);
  return (
    <section>
      <SectionHead title={t('Мои турниры', 'My tournaments')} />
      <div className="mb-3 flex gap-2" role="group" aria-label={t('Фильтр турниров', 'Filter tournaments')}>
        {TAGS.map(([key, en]) => (
          <button key={key} type="button" aria-pressed={tag === key} onClick={() => { impact('light'); setTag(key); }}
            className={`h-11 rounded-full px-4 text-[15px] font-semibold ${BTN_CHIP} ${tag === key ? '!bg-pc-text !text-pc-on-accent' : ''}`}>
            {t(key, en)}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <EmptyState className="min-h-[120px]" text={t('Здесь пока нет турниров', 'No tournaments here yet')} />
      ) : (
        <ul className="grid gap-2 lg:grid-cols-2 lg:gap-3">
          {(all ? list : list.slice(0, HISTORY_SHORT)).map((h) => (
            <li key={h.tournament_id} className="min-w-0">
              <Link href={`/tournament/${h.tournament_id}`} onClick={() => impact('light')}
                className={`${SURFACE} ${CARD_LINK} flex min-h-[64px] items-center justify-between gap-4 rounded-[20px] px-4 py-3`}>
                <span className="min-w-0">
                  <span className="block truncate text-[16px] font-semibold leading-[22px]">{tournamentName(h.name)}</span>
                  <span className="block truncate text-[13px] leading-[18px] text-pc-muted">
                    {[h.year, h.rank ? t(`${h.rank} место из ${h.participants}`, `rank ${h.rank} of ${h.participants}`) : null, t(`${h.points} ${plural(h.points, 'очко', 'очка', 'очков')}`, `${h.points} ${h.points === 1 ? 'point' : 'points'}`)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 text-[17px] font-semibold tabular-nums">
                  <span className="sr-only">{t('Точность', 'Accuracy')} </span>{h.accuracy === null ? '—' : `${Math.round(h.accuracy)}%`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!all && list.length > HISTORY_SHORT && (
        <button type="button" onClick={() => { impact('light'); setAll(true); }}
          className={`mt-3 h-12 w-full rounded-full text-[17px] font-semibold ${BTN_CHIP}`}>
          {t('Показать все', 'Show all')} {list.length}
        </button>
      )}
    </section>
  );
}

const Skeleton = () => (
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-12 lg:gap-4" aria-hidden>
    {['h-[326px] col-span-2 lg:col-span-7', 'h-[326px] col-span-2 lg:col-span-5', 'h-[172px] lg:col-span-3', 'h-[172px] lg:col-span-3', 'h-[172px] col-span-2 lg:col-span-6']
      .map((c, i) => <div key={i} className={`animate-pulse rounded-[24px] bg-pc-surface ${c}`} />)}
  </div>
);

export default function ProfilePage() {
  const t = useT();
  const { impact } = useHapticFeedback();
  const { data: stats } = useApi<ProfileStats>('/api/users/profile/stats');
  const { cabinet, failed } = useCabinet();
  // Вход на сайте (Telegram-виджет или Яндекс ID): можно выйти и зайти в другой аккаунт.
  // В мини-аппе аккаунт = аккаунт Telegram, выходить там некуда.
  const [siteUser, setSiteUser] = useState<SiteUser | null>(null);
  useEffect(() => { if (!inTelegram()) setSiteUser(getSiteUser()); }, []);
  const signOut = () => {
    impact('light');
    logout();
    window.location.replace('/');  // полная перезагрузка: сбрасываем данные прошлого аккаунта из памяти
  };

  const name = stats?.name || cabinet?.user.name || '';
  const rank = stats?.cumulative.find((s) => s.category === 'Overall')?.rank;
  const since = cabinet?.user.since;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-pc-base pb-32 font-onest text-pc-text lg:pb-16">
        <main className="mx-auto flex w-full max-w-[720px] flex-col gap-8 px-4 pt-[calc(24px+env(safe-area-inset-top))] md:px-6 lg:max-w-[1200px] lg:px-8 lg:pt-10">
          <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
            <div className="min-w-0">
              <h1 className="min-h-[34px] truncate text-[28px] font-bold leading-[34px] tracking-[-0.02em] lg:text-[40px] lg:leading-[46px]">{name || t('Профиль', 'Profile')}</h1>
              <p className="mt-1 min-h-[20px] text-[15px] leading-[20px] text-pc-muted">
                {since && `${t('В игре с', 'Playing since')} ${monthOf(Number(since.slice(5, 7)) - 1)} ${since.slice(0, 4)}`}
              </p>
            </div>
            <dl className="grid shrink-0 grid-cols-[repeat(3,auto)] justify-between gap-4 lg:flex lg:gap-12">
              <Kpi label={t('Место в топе', 'Overall rank')} value={rank ? String(rank) : '—'} />
              <Kpi label={t('Очки', 'Points')} value={cabinet ? cabinet.summary.points.toLocaleString(locale()) : '—'} />
              <Kpi label={t('Турниры', 'Tournaments')} value={cabinet ? String(cabinet.summary.tournaments) : '—'} />
            </dl>
          </header>

          {cabinet ? (
            <>
              <Dashboard cabinet={cabinet} />
              <TrophyShelf trophies={cabinet.trophies} />
              <Achievements items={cabinet.achievements} />
              {cabinet.history.length > 0 && <History rows={cabinet.history} />}
            </>
          ) : failed ? (
            <EmptyState className="min-h-[220px]" text={t('Не удалось загрузить профиль', 'Couldn’t load your profile')}
              action={{ label: t('Повторить', 'Try again'), onClick: () => window.location.reload() }} />
          ) : <Skeleton />}

          <nav aria-label={t('Ещё', 'More')} className="grid gap-2 lg:grid-cols-3 lg:gap-3">
            {[[t('Рейтинг турниров', 'Tournament rankings'), '/leaderboard/tournaments'], [t('Рейтинг Дейли', 'Daily rankings'), '/leaderboard/daily'], [t('Правила игры', 'How to play'), '/rules']].map(([label, href]) => (
              <Link key={href} href={href} onClick={() => impact('light')}
                className={`${SURFACE} ${CARD_LINK} flex h-14 items-center justify-between rounded-[20px] px-4 text-[16px] font-semibold`}>
                {label}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="opacity-70" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
              </Link>
            ))}
          </nav>

          <div className="flex items-center justify-between gap-3 lg:hidden">
            <span className="text-[16px] font-semibold leading-[22px]">{t('Язык', 'Language')}</span>
            <LangSwitch />
          </div>

          {siteUser && (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-[13px] leading-[18px] text-pc-muted">{t('Аккаунт', 'Account')}</span>
                <span className="block truncate text-[16px] font-semibold leading-[22px]">{siteUser.first_name || siteUser.username || t('Игрок', 'Player')}</span>
              </div>
              <button type="button" onClick={signOut} className={`h-12 shrink-0 rounded-full px-6 text-[17px] font-semibold ${BTN_CHIP}`}>{t('Выйти', 'Sign out')}</button>
            </div>
          )}
        </main>
      </div>
    </MotionConfig>
  );
}
