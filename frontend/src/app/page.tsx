'use client';
import { useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import useTournaments from '../hooks/useTournaments';
import useAuth from '../hooks/useAuth';
import { isGuest, goLogin } from '@/lib/loginPrompt';
import { HomeRooms } from '@/components/rooms/HomeRooms';
import { BracketHero } from '@/components/home/BracketHero';
import { DailyStrip } from '@/components/home/DailyStrip';
import { WeekTournaments } from '@/components/home/WeekTournaments';

// Главная по макету Figma «TennisChallenge → Clean → 01 Главная».
// Телефон: одна колонка 16px от краёв. Планшет: колонка до 720px.
// Компьютер (от 1024px): слева «Моя сетка» и турниры в две колонки, справа лента «Матчи дня».
export default function Home() {
  const { tournaments, error } = useTournaments();
  const { user, isLoading: authLoading } = useAuth();
  const [guest, setGuest] = useState(false);
  useEffect(() => { if (!authLoading) setGuest(isGuest()); }, [authLoading]);

  const name = user?.firstName || 'Друг';

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen overflow-x-hidden bg-pc-base pb-32 font-onest text-pc-text lg:pb-16">
        <main className="mx-auto flex w-full max-w-[720px] flex-col gap-8 px-4 pt-[calc(16px+env(safe-area-inset-top))] md:px-6 lg:max-w-[1200px] lg:gap-10 lg:px-8 lg:pt-10">

          {guest ? (
            <header className="mt-12 flex flex-col gap-5 rounded-[24px] bg-pc-surface p-6 lg:mt-0 lg:flex-row lg:items-center lg:justify-between lg:p-8">
              <div>
                <h1 className="text-balance text-[28px] font-bold leading-[34px] tracking-[-0.02em] lg:text-[36px] lg:leading-[42px]">
                  Прогнозы на теннис: <span className="text-pc-lime">угадай сетку</span>
                </h1>
                <p className="mt-2 max-w-[560px] text-pretty text-[16px] leading-[24px] text-pc-muted">
                  Заполняй сетки турниров ATP и WTA, угадывай победителей матчей дня и поднимайся в рейтинге. Бесплатно и без ставок.
                </p>
              </div>
              <button type="button" onClick={goLogin}
                className="login-press h-12 shrink-0 rounded-full bg-pc-lime px-7 text-[17px] font-bold leading-[22px] text-pc-on-accent">
                Войти и участвовать
              </button>
            </header>
          ) : (
            <header className="-mb-4 mt-12 flex items-center gap-3 lg:mb-0 lg:mt-0">
              {user?.photoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={user.photoUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
                : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-pc-chip text-[17px] font-bold text-pc-muted">{name.slice(0, 1)}</span>}
              <h1 className="truncate text-[20px] font-bold leading-[26px] tracking-[-0.01em] lg:text-[28px] lg:tracking-[-0.02em] lg:leading-[34px]">{name}</h1>
            </header>
          )}

          {error && <p className="text-[15px] text-pc-live">Не получилось загрузить турниры: {error}</p>}

          {/* Один блок «Матчи дня» на все ширины: на телефоне он идёт после сетки, на компьютере стоит справа */}
          <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-x-10 lg:gap-y-10">
            <div className="min-w-0 lg:col-start-1 lg:row-start-1"><BracketHero tournaments={tournaments} /></div>
            <div className="min-w-0 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start"><DailyStrip /></div>
            <div className="min-w-0 lg:col-start-1 lg:row-start-2"><WeekTournaments tournaments={tournaments} /></div>
          </div>

          {!authLoading && <HomeRooms guest={guest} />}
        </main>
      </div>
    </MotionConfig>
  );
}
