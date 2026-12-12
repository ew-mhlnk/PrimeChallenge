'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import useTournaments from '../hooks/useTournaments';
import useAuth from '../hooks/useAuth';
import { isGuest, goLogin } from '@/lib/loginPrompt';
import { Tournament } from '@/types';
import { TournamentCard } from '@/components/tournament/TournamentCard';
import { FinalsCard } from '@/components/finals/FinalsCard';
import { isFinalsTournament } from '@/components/finals/shared/helpers';
import { HomeRooms } from '@/components/rooms/HomeRooms';
// Импортируем наш новый баннер
// import { PromoBanner } from '@/components/promo/PromoBanner';

interface FilterPillProps {
  label: string;
  isActive: boolean;
  onClick: () => void;
  colorClass: string;
}

const FilterPill = ({ label, isActive, onClick, colorClass }: FilterPillProps) => {
  return (
    <button
      onClick={onClick}
      className={`
        relative px-5 py-2 rounded-full text-[12px] font-bold tracking-wide transition-all duration-300
        ${isActive ? 'text-white shadow-lg scale-105' : 'text-[#8E8E93] bg-[#1C1C1E] border border-white/5'}
      `}
    >
      {isActive && (
        <motion.div
          layoutId="activeTagBg"
          className={`absolute inset-0 rounded-full -z-10 ${colorClass}`}
          initial={false}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        />
      )}
      <span className={`relative z-10 ${isActive && label === 'ТБШ' ? 'text-black/80' : ''}`}>
        {label}
      </span>
    </button>
  );
};

const LoadingScreen = () => (
  <div className="fixed inset-0 z-50 bg-[#141414] flex flex-col items-center justify-center">
    <div className="relative z-10 flex flex-col items-center gap-4">
        <div className="w-12 h-12 border-4 border-[#00B2FF] border-t-transparent rounded-full animate-spin" />
        <p className="text-[#00B2FF] font-bold text-sm tracking-widest uppercase animate-pulse">Загрузка...</p>
    </div>
  </div>
);

export default function Home() {
  const { tournaments, error, isLoading } = useTournaments();
  const { user, isLoading: authLoading } = useAuth();
  const [guest, setGuest] = useState(false);
  useEffect(() => { if (!authLoading) setGuest(isGuest()); }, [authLoading]);
  const [selectedTag, setSelectedTag] = useState<string>('ВСЕ');

  const filters = [
    { label: 'ВСЕ', color: 'bg-[#007AFF]' },
    { label: 'ATP', color: 'bg-[#002BFF]' },
    { label: 'WTA', color: 'bg-[#7B00FF]' },
    { label: 'ТБШ', color: 'bg-gradient-to-r from-[#FDF765] to-[#DAB07F]' },
  ];

  if (isLoading) return <LoadingScreen />;
  if (error) return <p className="text-red-500 px-8 pt-20">Ошибка: {error}</p>;

  // Фильтруем: только ACTIVE и CLOSED
  const activeTournaments = tournaments ? tournaments.filter((tournament: Tournament) => {
    if (!['ACTIVE', 'CLOSED'].includes(tournament.status)) return false;
    if (selectedTag === 'ВСЕ') return true;
    return tournament.tag === selectedTag;
  }) : [];

  // Сортируем: ТБШ (Grand Slam) всегда в начале
  const sortedActiveTournaments = [...activeTournaments].sort((a, b) => {
    // Итоговые турниры закреплены сверху
    const finalsOrder = Number(isFinalsTournament(b)) - Number(isFinalsTournament(a));
    if (finalsOrder !== 0) return finalsOrder;
    const isASlam = a.tag === 'ТБШ' || (a.tag && (a.tag.includes('ТБШ') || a.tag.toUpperCase().includes('SLAM')));
    const isBSlam = b.tag === 'ТБШ' || (b.tag && (b.tag.includes('ТБШ') || b.tag.toUpperCase().includes('SLAM')));
    if (isASlam && !isBSlam) return -1;
    if (!isASlam && isBSlam) return 1;
    return 0;
  });

  const userName = user?.firstName || 'Друг';

  return (
    <div className="min-h-screen bg-[#141414] text-white flex flex-col relative overflow-x-hidden pb-32 lg:pb-16">
      <main className="relative z-10 px-6 pt-12 flex flex-col gap-8 w-full lg:mx-auto lg:max-w-[1200px] lg:px-8 lg:pt-10 lg:gap-10">
        {/* Приветствие; гостю коротко объясняем игру и зовём войти */}
        {guest ? (
          <header className="mt-2 flex flex-col gap-5 rounded-[28px] border border-white/[0.07] bg-gradient-to-br from-[#00B2FF]/[0.12] to-transparent p-6 lg:flex-row lg:items-center lg:justify-between lg:p-8">
            <div>
              <span className="mb-2 block text-[13px] font-medium uppercase tracking-[0.18em] text-[#8E8E93]">Prime Bracket</span>
              <h1 className="text-[30px] font-bold leading-[1.02] tracking-tight text-white lg:text-[40px]">
                Прогнозы на теннис: <span className="text-[#00B2FF]">угадай сетку</span>
              </h1>
              <p className="mt-3 max-w-[560px] text-[15px] leading-snug text-[#A1A1A6]">
                Заполняй сетки турниров ATP и WTA, угадывай победителей матчей дня и поднимайся в рейтинге. Бесплатно и без ставок.
              </p>
            </div>
            <button type="button" onClick={goLogin}
              className="login-press h-12 shrink-0 rounded-[14px] bg-[#00B2FF] px-7 text-[15px] font-semibold text-white">
              Войти и участвовать
            </button>
          </header>
        ) : (
          <header className="flex flex-col justify-center mt-2">
            <span className="text-[14px] text-[#8E8E93] font-medium uppercase tracking-wide mb-1">
              Prime Bracket
            </span>
            <h1 className="text-[32px] lg:text-[44px] font-bold text-white leading-none tracking-tight">
              Привет, <span className="text-[#00B2FF]">{userName}</span>
            </h1>
          </header>
        )}

        {/* Баннер отключен, вернуть: раскомментировать строку ниже и импорт вверху */}
        {/* <PromoBanner /> */}

        {/* Список турниров */}
        <section>
          <div className="flex justify-between items-end mb-4">
            <h2 className="text-[20px] lg:text-[24px] font-bold text-white tracking-tight">
              Турниры этой недели
            </h2>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-4 -mx-6 px-6 scrollbar-hide lg:mx-0 lg:px-0">
            {filters.map((f) => (
              <FilterPill 
                key={f.label} 
                label={f.label} 
                isActive={selectedTag === f.label}
                colorClass={f.color}
                onClick={() => setSelectedTag(f.label)}
              />
            ))}
          </div>
          <div className="flex flex-col gap-3 mt-1 lg:grid lg:grid-cols-2 lg:gap-4 xl:grid-cols-3 lg:[&>*]:mb-0">
            {!tournaments ? (
               [1,2].map(i => (
                 <div key={i} className="h-[120px] w-full bg-[#1C1C1E] rounded-[24px] animate-pulse border border-white/5" />
               ))
            ) : sortedActiveTournaments.length === 0 ? (
                <div className="text-center py-10">
                    <p className="text-[#8E8E93] text-sm">Нет активных турниров</p>
                    <Link href="/archive" className="text-[#007AFF] text-sm mt-2 block">Посмотреть календарь</Link>
                </div>
            ) : (
                sortedActiveTournaments.map((tournament: Tournament) => (
                  isFinalsTournament(tournament)
                    ? <FinalsCard key={tournament.id} tournament={tournament} />
                    : <TournamentCard key={tournament.id} tournament={tournament} />
                ))
            )}
          </div>
        </section>

        {/* Комнаты с друзьями */}
        {!authLoading && <HomeRooms guest={guest} />}
      </main>
    </div>
  );
}