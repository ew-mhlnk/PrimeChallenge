'use client';

import { useState, useEffect, useCallback } from 'react';
import { DayCalendar, Popover } from '@/components/ui/Calendar';
import { motion, AnimatePresence, PanInfo } from 'framer-motion';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';

// --- ИКОНКИ ---
const ChevronLeft = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18L9 12L15 6"/></svg>;
const ChevronRight = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18L15 12L9 6"/></svg>;
const CalendarIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#00B2FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
    <line x1="16" y1="2" x2="16" y2="6"></line>
    <line x1="8" y1="2" x2="8" y2="6"></line>
    <line x1="3" y1="10" x2="21" y2="10"></line>
  </svg>
);

// --- АНИМАЦИЯ ---
const variants = {
  enter: (direction: number) => ({ x: direction > 0 ? 50 : -50, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction < 0 ? 50 : -50, opacity: 0 }),
};

interface Props {
  selectedDate: Date;
  onSelect: (date: Date) => void;
}

export const DateSelector = ({ selectedDate, onSelect }: Props) => {
  const { impact, selection } = useHapticFeedback();
  
  const [weekStart, setWeekStart] = useState<Date>(getMonday(selectedDate));
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const closeCalendar = useCallback(() => setIsCalendarOpen(false), []);
  const [direction, setDirection] = useState(0);

  useEffect(() => {
    setWeekStart(getMonday(selectedDate));
  }, [selectedDate]);

  function getMonday(d: Date) {
    const date = new Date(d);
    const day = date.getDay(); 
    const diff = date.getDate() - day + (day === 0 ? -6 : 1); 
    return new Date(date.setDate(diff));
  }

  const changeWeek = (dir: 'prev' | 'next') => {
    selection();
    setDirection(dir === 'next' ? 1 : -1);
    const newStart = new Date(weekStart);
    newStart.setDate(weekStart.getDate() + (dir === 'next' ? 7 : -7));
    setWeekStart(newStart);
  };

  const handleDragEnd = (event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const threshold = 30; 
    if (info.offset.x < -threshold) changeWeek('next');
    else if (info.offset.x > threshold) changeWeek('prev');
  };

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

  const isSameDay = (d1: Date, d2: Date) => 
    d1.getDate() === d2.getDate() && 
    d1.getMonth() === d2.getMonth() && 
    d1.getFullYear() === d2.getFullYear();

  const monthName = weekStart.toLocaleString('ru-RU', { month: 'long' });
  const yearName = weekStart.getFullYear();
  const title = `${monthName.charAt(0).toUpperCase() + monthName.slice(1)} ${yearName}`;

  return (
    <div className="flex flex-col gap-3 mb-2 w-full">
      
      {/* 1. HEADER */}
      <div className="flex items-center justify-between px-2">
         <h3 className="text-[17px] font-bold text-white capitalize tracking-tight">
            {title}
         </h3>
         <div className="flex items-center gap-2">
         {!isSameDay(selectedDate, new Date()) && (
           <button onClick={() => { impact('light'); onSelect(new Date()); }}
             className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-[#00B2FF] transition-transform duration-150 active:scale-[0.97]">
             Сегодня
           </button>
         )}
         <div className="relative">
           <button
              onClick={() => { impact('light'); setIsCalendarOpen((v) => !v); }}
              aria-label="Выбрать дату" aria-expanded={isCalendarOpen}
              className={`w-9 h-9 flex items-center justify-center rounded-full border active:scale-95 transition-[transform,background-color] duration-150 ${isCalendarOpen ? 'border-[#00B2FF]/40 bg-[#00B2FF]/10' : 'bg-[#1C1C1E] border-white/5'}`}
           >
              <CalendarIcon />
           </button>
           <Popover open={isCalendarOpen} onClose={closeCalendar}>
             <DayCalendar selected={selectedDate} onSelect={(d) => { impact('medium'); onSelect(d); setIsCalendarOpen(false); }} />
             {!isSameDay(selectedDate, new Date()) && (
               <div className="border-t border-white/5 p-2">
                 <button onClick={() => { impact('medium'); onSelect(new Date()); setIsCalendarOpen(false); }}
                   className="w-full rounded-[10px] py-2 text-[13px] font-semibold text-[#00B2FF] transition-colors duration-150 hover:bg-[#2C2C2E]">
                   Сегодня
                 </button>
               </div>
             )}
           </Popover>
         </div>
         </div>
      </div>

      {/* 2. ЛЕНТА */}
      <div className="relative w-full">
          <div className="flex items-center justify-between gap-1 w-full">
             
             {/* Стрелка Влево */}
             <button onClick={() => changeWeek('prev')} className="w-8 h-10 z-10 flex flex-shrink-0 items-center justify-center text-[#8E8E93] hover:text-white active:scale-90 transition rounded-lg hover:bg-white/5">
                <ChevronLeft />
             </button>

             {/* СЛАЙДЕР (Увеличили высоту до 75px, чтобы не обрезало) */}
             <div className="flex-1 overflow-hidden relative h-[75px]"> 
                <AnimatePresence initial={false} custom={direction} mode="popLayout">
                    <motion.div
                        key={weekStart.toISOString()}
                        custom={direction}
                        variants={variants}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        transition={{ x: { type: "spring", stiffness: 300, damping: 30 }, opacity: { duration: 0.2 } }}
                        drag="x"
                        dragConstraints={{ left: 0, right: 0 }}
                        dragElastic={0.2}
                        onDragEnd={handleDragEnd}
                        
                        // Добавили padding-top, чтобы тень/scale не резались сверху
                        className="grid grid-cols-7 gap-1.5 w-full absolute top-1 px-0.5"
                    >
                        {weekDays.map((date, idx) => {
                          const isActive = isSameDay(date, selectedDate);
                          const isToday = isSameDay(date, new Date());
                          const dayOfWeek = date.toLocaleString('ru-RU', { weekday: 'short' }).toUpperCase().replace('.', '');
                          const dayNumber = date.getDate();

                          return (
                            <div
                              key={idx}
                              onClick={() => {
                                if (!isActive) {
                                  impact('light');
                                  onSelect(date);
                                }
                              }}
                              className="relative group flex flex-col items-center w-full cursor-pointer"
                            >
                              <div 
                                className={`
                                   relative w-full aspect-[35/55] min-w-[28px] 
                                   rounded-[13px] p-[1px] transition-all duration-300
                                   ${isActive ? 'shadow-[0_0_15px_rgba(0,178,255,0.4)] scale-105 z-10' : ''}
                                `}
                                style={{
                                    background: isActive 
                                        ? '#00B2FF' 
                                        : 'linear-gradient(90deg, #212121 0%, #161616 100%)' 
                                }}
                              >
                                  <div 
                                    className="w-full h-full rounded-[12px] flex flex-col items-center justify-center gap-0.5"
                                    style={{
                                        background: isActive 
                                            ? '#00B2FF' 
                                            : 'linear-gradient(90deg, #1B1A1E 0%, #161616 100%)' 
                                    }}
                                  >
                                        <span className={`text-[9px] font-bold leading-none ${isActive ? 'text-white' : 'text-[#616171]'}`}>
                                            {dayOfWeek}
                                        </span>
                                        <span className={`text-[15px] font-bold leading-none ${isActive ? 'text-white' : isToday ? 'text-[#00B2FF]' : 'text-white'}`}>
                                            {dayNumber}
                                        </span>
                                        <span className={`mt-0.5 h-1 w-1 rounded-full ${isToday ? (isActive ? 'bg-white' : 'bg-[#00B2FF]') : 'bg-transparent'}`} />
                                  </div>
                              </div>
                            </div>
                          );
                        })}
                    </motion.div>
                </AnimatePresence>
             </div>

             {/* Стрелка Вправо */}
             <button onClick={() => changeWeek('next')} className="w-8 h-10 z-10 flex flex-shrink-0 items-center justify-center text-[#8E8E93] hover:text-white active:scale-90 transition rounded-lg hover:bg-white/5">
                <ChevronRight />
             </button>
          </div>
      </div>

    </div>
  );
};

