'use client';

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, PanInfo } from 'framer-motion';
import { DayCalendar, Popover } from '@/components/ui/Calendar';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BTN_CHIP, EASE_OUT, TEXT_LINK } from '@/components/home/shared';
import { useT } from '@/hooks/useT';
import { locale, monthName, weekDays } from '@/lib/dates';

// Неделя по макету «04 Календарь» (Figma: Clean): месяц Headline 17/22, под ним 16 и семь дней.
// День — колонка 48 шириной: название и число по 17/22, выбранный день — лаймовая плашка 48×88 со скруглением 16.
// Листаем неделю свайпом или стрелками (как год на экране «Календарь»), месяц открывает календарь целиком.

const Chevron = ({ dir }: { dir: 'l' | 'r' | 'd' }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={dir === 'l' ? 'M15 18L9 12L15 6' : dir === 'r' ? 'M9 18L15 12L9 6' : 'M6 9l6 6 6-6'} />
  </svg>
);

const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';

const sameDay = (a: Date, b: Date) =>
  a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();

function getMonday(d: Date) {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date;
}

const variants = {
  enter: (dir: number) => ({ x: dir > 0 ? 40 : -40, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir > 0 ? -40 : 40, opacity: 0 }),
};

export const DateSelector = ({ selectedDate, onSelect }: { selectedDate: Date; onSelect: (date: Date) => void }) => {
  const t = useT();
  const { impact, selection } = useHapticFeedback();
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(selectedDate));
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const [direction, setDirection] = useState(0);
  const today = new Date();

  useEffect(() => {
    const next = getMonday(selectedDate);
    if (next.getTime() === weekStart.getTime()) return;
    setDirection(next > weekStart ? 1 : -1);
    setWeekStart(next);
    // Неделю двигаем только при смене выбранного дня, листание стрелками её не трогает
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate]);

  const changeWeek = (dir: 1 | -1) => {
    selection();
    setDirection(dir);
    setWeekStart((cur) => new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + dir * 7));
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -40 || info.velocity.x < -400) changeWeek(1);
    else if (info.offset.x > 40 || info.velocity.x > 400) changeWeek(-1);
  };

  const days = Array.from({ length: 7 }, (_, i) => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i));
  // Месяц недели — по её четвергу: неделя «29 дек – 4 янв» относится к январю, если в нём большая часть дней
  const thu = days[3];
  const title = `${monthName(thu.getMonth())} ${thu.getFullYear()}`;
  const isToday = sameDay(selectedDate, today);

  return (
    <div className="w-full">
      <div className="flex h-10 items-center justify-between">
        <div className="relative">
          <button type="button" onClick={() => { impact('light'); setOpen((v) => !v); }} aria-expanded={open} aria-haspopup="dialog"
            className={`-ml-2 flex h-10 items-center gap-1 rounded-full px-2 text-[17px] font-semibold leading-[22px] ${TEXT_LINK}`}>
            {title}
            <span className={`opacity-70 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}><Chevron dir="d" /></span>
          </button>
          <Popover open={open} onClose={close} align="start">
            <DayCalendar selected={selectedDate} onSelect={(d) => { impact('medium'); onSelect(d); setOpen(false); }} />
          </Popover>
        </div>
        <div className="flex items-center gap-2">
          {!isToday && (
            <button type="button" onClick={() => { impact('light'); onSelect(new Date()); }}
              className={`flex h-10 items-center rounded-full px-2 text-[15px] font-medium leading-[20px] ${TEXT_LINK}`}>
              {t('Сегодня', 'Today')}
            </button>
          )}
          <button type="button" aria-label={t('Предыдущая неделя', 'Previous week')} onClick={() => changeWeek(-1)}
            className={`flex h-10 w-10 items-center justify-center rounded-full ${BTN_CHIP}`}><Chevron dir="l" /></button>
          <button type="button" aria-label={t('Следующая неделя', 'Next week')} onClick={() => changeWeek(1)}
            className={`flex h-10 w-10 items-center justify-center rounded-full ${BTN_CHIP}`}><Chevron dir="r" /></button>
        </div>
      </div>

      <div className="relative mt-4 h-[88px] overflow-hidden">
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <motion.div key={weekStart.getTime()} custom={direction} variants={variants}
            initial="enter" animate="center" exit="exit"
            transition={{ duration: 0.22, ease: EASE_OUT }}
            drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.2} onDragEnd={onDragEnd}
            className="absolute inset-0 flex touch-pan-y justify-between">
            {days.map((d, i) => {
              const on = sameDay(d, selectedDate);
              const now = sameDay(d, today);
              return (
                <button key={i} type="button" onClick={() => { if (!on) { impact('light'); onSelect(d); } }}
                  aria-pressed={on} aria-current={now ? 'date' : undefined}
                  aria-label={d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}
                  className={`relative flex h-[88px] w-12 flex-col items-center gap-1 rounded-[16px] pt-5 text-[17px] font-semibold leading-[22px] transition-colors duration-150 ${RING}
                    ${on ? 'bg-pc-lime text-pc-on-accent' : '[@media(hover:hover)]:hover:bg-pc-surface active:bg-pc-surface-press'}`}>
                  <span className={on ? '' : 'text-pc-muted/30'}>{weekDays()[i].toUpperCase()}</span>
                  <span className={`tabular-nums ${on ? '' : 'text-pc-muted'}`}>{d.getDate()}</span>
                  {now && <span aria-hidden className={`absolute bottom-2.5 h-1 w-1 rounded-full ${on ? 'bg-pc-on-accent/60' : 'bg-pc-lime'}`} />}
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};
