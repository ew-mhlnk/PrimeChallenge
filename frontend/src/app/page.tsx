'use client';
import { useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import useTournaments from '../hooks/useTournaments';
import useAuth from '../hooks/useAuth';
import { isGuest, goLogin } from '@/lib/loginPrompt';
import { HomeRooms } from '@/components/rooms/HomeRooms';
import { BracketHero } from '@/components/home/BracketHero';
import { DailyStrip } from '@/components/home/DailyStrip';
import { PredictionsBlock } from '@/components/home/PredictionsBlock';
import { WeekTournaments } from '@/components/home/WeekTournaments';
import { SeasonProgress } from '@/components/home/SeasonProgress';
import { SectionHead } from '@/components/home/shared';
import Intro from '@/components/onboarding/Intro';
import { LangSwitch } from '@/components/LangSwitch';
import { useT } from '@/hooks/useT';

// Главная по макету Figma «TennisChallenge → Clean → 01 Главная».
// Телефон: одна колонка 16px от краёв. Планшет: колонка до 720px.
// Компьютер (от 1024px): «Моя сетка» и «Матчи дня» рядом одной высоты, ниже турниры, прогресс сезона и комнаты.
export default function Home() {
  const t = useT();
  const { tournaments, error, isLoading } = useTournaments();
  // Пока список грузится, блоки показывают скелетоны, а не пустые состояния
  const loaded = isLoading ? null : tournaments;
  const { user, isLoading: authLoading } = useAuth();
  const [guest, setGuest] = useState(false);
  useEffect(() => { if (!authLoading) setGuest(isGuest()); }, [authLoading]);

  const name = user?.firstName || t('Друг', 'Friend');

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen overflow-x-hidden bg-pc-base pb-32 font-onest text-pc-text lg:pb-16">
        <main className="mx-auto flex w-full max-w-[720px] flex-col gap-8 px-4 pt-[calc(16px+env(safe-area-inset-top))] md:px-6 lg:max-w-[1280px] lg:gap-12 lg:px-8 lg:pt-10">

          {guest ? (
            <div className="mt-12 flex flex-col gap-4 lg:mt-0">
            <LangSwitch className="self-end lg:hidden" />
            <header className="flex flex-col gap-5 rounded-[24px] bg-pc-surface p-6 lg:flex-row lg:items-center lg:justify-between lg:p-8">
              <div>
                <h1 className="text-balance text-[28px] font-bold leading-[34px] tracking-[-0.02em] lg:text-[36px] lg:leading-[42px]">
                  {t('Прогнозы на теннис:', 'Tennis predictions:')} <span className="text-pc-lime">{t('угадай сетку', 'call the bracket')}</span>
                </h1>
                <p className="mt-2 max-w-[560px] text-pretty text-[16px] leading-[24px] text-pc-muted">
                  {t('Заполняй сетки турниров ATP и WTA, угадывай победителей матчей дня и поднимайся в рейтинге. Бесплатно и без ставок.',
                    'Fill in ATP and WTA brackets, pick the winners of today’s matches and climb the rankings. Free, no betting.')}
                </p>
              </div>
              <button type="button" onClick={goLogin}
                className="login-press h-12 shrink-0 rounded-full bg-pc-lime px-7 text-[17px] font-bold leading-[22px] text-pc-on-accent">
                {t('Войти и участвовать', 'Sign in and play')}
              </button>
            </header>
            </div>
          ) : (
            <header className="-mb-4 mt-12 flex items-center gap-3 lg:mb-0 lg:mt-0">
              {user?.photoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={user.photoUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
                : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-pc-chip text-[17px] font-bold text-pc-muted">{name.slice(0, 1)}</span>}
              <h1 className="truncate text-[20px] font-bold leading-[26px] tracking-[-0.01em] lg:text-[28px] lg:tracking-[-0.02em] lg:leading-[34px]">{name}</h1>
            </header>
          )}

          {error && <p className="text-[15px] text-pc-live">{t('Не получилось загрузить турниры', 'Couldn’t load the tournaments')}: {error}</p>}

          {/* Компьютер: сетка 12 колонок. «Моя сетка» (8) и «Матчи дня» (4) одной высоты, у обеих заголовок
              на одной линии; ниже «Турниры недели», «Прогресс сезона» и «Комнаты» во всю ширину. Телефон: всё по очереди. */}
          <div className="flex flex-col gap-8 lg:grid lg:grid-cols-12 lg:gap-x-6 lg:gap-y-12">
            <section className="min-w-0 lg:col-span-8">
              <SectionHead title={t('Моя сетка', 'My bracket')} className="hidden lg:flex" />
              <BracketHero tournaments={loaded} />
            </section>
            {/* До первого матча сезона здесь опрос с предсказаниями, потом «Матчи дня» */}
            <div className="min-w-0 lg:col-span-4"><PredictionsBlock fallback={<DailyStrip />} /></div>
            <div className="min-w-0 lg:col-span-12"><WeekTournaments tournaments={loaded} /></div>
            <div className="min-w-0 lg:col-span-12"><SeasonProgress tournaments={loaded} /></div>
          </div>

          {!authLoading && <HomeRooms guest={guest} />}
        </main>
        <Intro tournaments={tournaments} />
      </div>
    </MotionConfig>
  );
}
