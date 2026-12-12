'use client';

import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import Image from 'next/image';

const BackIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 19L8 12L15 5"/></svg>
);

export default function LeaderboardHub() {
  const router = useRouter();
  const { impact } = useHapticFeedback();

  const handleNav = (path: string) => {
      impact('light');
      router.push(path);
  };

  return (
    <div className="min-h-screen bg-[#141414] text-white flex flex-col pb-32">
      
      {/* HEADER */}
      <header className="sticky top-0 z-30 bg-[#141414]/95 backdrop-blur-md pt-6 pb-4 px-6 border-b border-white/5">
            <div className="relative flex items-center justify-center min-h-[40px]">
                <button 
                    onClick={() => { impact('light'); router.back(); }} 
                    className="absolute left-0 w-10 h-10 flex items-center justify-center rounded-full bg-[#1C1C1E] border border-white/5 active:scale-90 transition-transform"
                >
                    <BackIcon />
                </button>
                <h1 className="text-[20px] font-bold text-white tracking-tight leading-none">
                    Лидерборды
                </h1>
            </div>
      </header>

      <main className="px-4 mt-6 flex flex-col gap-5">
          
          {/* ========================================== */}
          {/* КАРТОЧКА 1: ПО ТУРНИРАМ (КУБОК) */}
          {/* ========================================== */}
          <motion.div 
            whileTap={{ scale: 0.98 }}
            onClick={() => handleNav('/leaderboard/tournaments')}
            className="relative w-full cursor-pointer group"
          >
            <div className="relative h-[160px] w-full rounded-[24px] bg-[#161616] border border-white/5 overflow-hidden flex items-center shadow-2xl">
                
                {/* Градиент */}
                <div 
                    className="absolute right-[-10%] bottom-[-40%] w-[90%] h-[160%] pointer-events-none"
                    style={{
                        background: 'radial-gradient(50% 50% at 50% 50%, rgba(184, 134, 11, 0.45) 0%, rgba(26, 25, 28, 0) 100%)',
                        filter: 'blur(35px)',
                    }}
                />
                {/* Шум есть, блика (shine) нет */}
                <div className="absolute inset-0 bg-noise pointer-events-none opacity-20" />

                {/* Текст */}
                <div className="relative z-30 pl-8 flex flex-col justify-center h-full w-[55%]">
                    <span className="text-[20px] font-medium text-white uppercase tracking-wide leading-tight drop-shadow-md">
                        По турнирам
                    </span>
                    <span className="text-[12px] text-[#8E8E93] font-medium mt-1 leading-snug pr-2">
                        Рейтинги всех прошедших и активных турниров
                    </span>
                </div>

                {/* 
                   КАРТИНКА (КУБОК) 
                   right-[25px] - придвинули ближе к краю.
                */}
                <div className="absolute right-[25px] bottom-0 w-[40%] h-[90%] z-20 flex items-end justify-center pointer-events-none pb-3">
                    <div className="relative w-full h-full"> 
                        <Image 
                            src="/images/кубок.png" 
                            alt="Trophy" 
                            fill
                            className="object-contain object-bottom"
                            quality={100}
                            unoptimized={true}
                            priority
                        />
                    </div>
                </div>
            </div>
          </motion.div>


          {/* ========================================== */}
          {/* КАРТОЧКА 2: ДЕЙЛИ ЧЕЛЛЕНДЖ (РАКЕТКА) */}
          {/* ========================================== */}
          <motion.div 
            whileTap={{ scale: 0.98 }}
            onClick={() => handleNav('/leaderboard/daily')}
            className="relative w-full cursor-pointer group"
          >
            <div className="relative h-[160px] w-full rounded-[24px] bg-[#161616] border border-white/5 overflow-hidden flex items-center shadow-2xl">
                
                {/* Градиент */}
                <div 
                    className="absolute right-[-10%] bottom-[-40%] w-[90%] h-[160%] pointer-events-none"
                    style={{
                        background: 'radial-gradient(50% 50% at 50% 50%, rgba(9, 87, 108, 0.5) 0%, rgba(26, 25, 28, 0) 100%)',
                        filter: 'blur(35px)',
                    }}
                />
                {/* Шум есть, блика нет */}
                <div className="absolute inset-0 bg-noise pointer-events-none opacity-20" />

                {/* Текст */}
                <div className="relative z-30 pl-8 flex flex-col justify-center h-full w-[55%]">
                    <span className="text-[20px] font-medium text-white uppercase tracking-wide leading-tight drop-shadow-md">
                        Дейли<br />челлендж
                    </span>
                    <span className="text-[12px] text-[#8E8E93] font-medium mt-1 leading-snug">
                        Ежедневный рейтинг прогнозистов
                    </span>
                </div>

                {/* 
                   КАРТИНКА (РАКЕТКА) 
                   right-[25px] - придвинули ближе.
                */}
                <div className="absolute right-[25px] bottom-0 w-[45%] h-[105%] z-20 flex items-end justify-center pointer-events-none pb-0">
                    <div className="relative w-full h-full translate-y-3"> 
                        <Image 
                            src="/images/ракетка.png" 
                            alt="Racket" 
                            fill
                            className="object-contain object-bottom"
                            quality={100}
                            unoptimized={true}
                        /> 
                    </div>
                </div>

            </div>
          </motion.div>

          {/* ========================================== */}
          {/* КАРТОЧКА 3: КОМНАТЫ (ТАБЛИЦА С ДРУЗЬЯМИ) */}
          {/* ========================================== */}
          <motion.div
            whileTap={{ scale: 0.98 }}
            onClick={() => handleNav('/leaderboard/rooms')}
            className="relative w-full cursor-pointer group"
          >
            <div className="relative h-[160px] w-full rounded-[24px] bg-[#161616] border border-white/5 overflow-hidden flex items-center shadow-2xl">
                <div
                    className="absolute right-[-10%] bottom-[-40%] w-[90%] h-[160%] pointer-events-none"
                    style={{
                        background: 'radial-gradient(50% 50% at 50% 50%, rgba(0, 178, 255, 0.35) 0%, rgba(26, 25, 28, 0) 100%)',
                        filter: 'blur(35px)',
                    }}
                />
                <div className="absolute inset-0 bg-noise pointer-events-none opacity-20" />
                <div className="relative z-30 pl-8 flex flex-col justify-center h-full w-[52%]">
                    <span className="text-[20px] font-medium text-white uppercase tracking-wide leading-tight drop-shadow-md">
                        Комнаты
                    </span>
                    <span className="text-[12px] text-[#8E8E93] font-medium mt-1 leading-snug pr-2">
                        Чья компания сильнее: сумма очков по турнирам и за сезон
                    </span>
                </div>
                {/* Аватарки друзей */}
                <div className="absolute right-[24px] top-1/2 z-20 flex -translate-y-1/2 items-center pointer-events-none">
                    {['#00B2FF', '#FFD60A', '#30D158'].map((c, i) => (
                        <span key={c} className="flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-[#161616] text-[15px] font-bold text-black/70"
                          style={{ background: c, marginLeft: i ? -12 : 0, zIndex: 3 - i }}>
                          {['А', 'М', 'К'][i]}
                        </span>
                    ))}
                </div>
            </div>
          </motion.div>

      </main>
    </div>
  );
}