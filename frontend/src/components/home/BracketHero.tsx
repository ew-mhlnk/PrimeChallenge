'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Tournament } from '@/types';
import { PickProgress, usePickProgress } from '@/hooks/usePickProgress';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BTN_CHIP, BTN_LIME, EASE_OUT, PRESS, SlamTag, TourTag, parseMsk, tourOf, untilText } from './shared';
import { AO_BG, nextAustralianOpen } from '@/components/tournament/australianOpen';
import { tr } from '@/lib/lang';
import { daysText, locale } from '@/lib/dates';
import { tournamentName } from '@/lib/names';
import { useT } from '@/hooks/useT';

// «Моя сетка»: карусель открытых сеток (макет: 01 Главная, блок 408×200).
// Телефон: всё по центру, как в макете. Компьютер: текст и кнопка слева, обложка турнира справа.

export function useNow(stepMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}

// Высота блока одна на все состояния, чтобы колонки на компьютере совпадали
export const HERO_H = 'h-[200px] md:h-[240px] lg:h-[296px]';

const Slide = ({ t, now, progress }: { t: Tournament; now: number; progress?: PickProgress }) => {
  useT();
  const { impact } = useHapticFeedback();
  const open = t.status === 'ACTIVE';
  const close = parseMsk(t.close);
  const left = close ? close.getTime() - now : null;
  const timer = open
    ? (left !== null && left > 0 ? tr(`${untilText(left)} до закрытия`, `Closes in ${untilText(left)}`) : tr('Сетка открыта', 'Bracket open'))
    : tr('Прогнозы закрыты, турнир идёт', 'Picks closed, tournament under way');

  // Кнопка говорит, что осталось сделать: начать, продолжить с того же места или уже ничего
  const picked = progress?.picked ?? 0;
  const ready = open && !!progress && progress.total > 0 && picked >= progress.total;

  return (
    <div className="relative flex h-full w-full shrink-0 snap-center flex-col items-center justify-end overflow-hidden px-4 pb-[46px] lg:items-start lg:justify-center lg:px-10 lg:pb-0">
      {t.image_url && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={t.image_url} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50 lg:left-auto lg:w-[60%] lg:opacity-70" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-pc-surface/30 via-pc-surface/80 to-pc-surface lg:bg-gradient-to-r lg:from-pc-surface lg:from-40% lg:via-pc-surface/70 lg:to-pc-surface/10" />
        </>
      )}

      {/* Телефон: тег и название мелко сверху */}
      <div className="absolute left-4 right-4 top-4 flex items-center gap-2 lg:hidden">
        <TourTag tour={tourOf(t)} />
        <span className="truncate text-[13px] font-semibold leading-[18px] text-pc-muted">{tournamentName(t.name)}</span>
      </div>
      {/* Компьютер: тег и название крупно */}
      <div className="relative mb-2 hidden lg:flex">
        <TourTag tour={tourOf(t)} size="md" />
      </div>
      <h3 className="relative mb-1 hidden max-w-[60%] truncate text-[36px] font-bold leading-[42px] tracking-[-0.02em] text-pc-text lg:block">{tournamentName(t.name)}</h3>

      <p className="relative mb-3 text-[14px] font-medium leading-[20px] tabular-nums text-pc-muted lg:mb-6 lg:text-[16px] lg:leading-[24px]">{timer}</p>
      <motion.div whileTap={PRESS} className="relative">
        <Link href={`/tournament/${t.id}`} onClick={() => impact('medium')}
          className={`flex h-12 min-w-[200px] items-center justify-center rounded-full px-7 text-[17px] font-bold leading-[22px] gap-2 ${open && !ready ? BTN_LIME : BTN_CHIP}`}>
          {!open ? tr('Смотреть сетку', 'View bracket') : ready ? (
            <>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-pc-lime" aria-hidden><path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {tr('Сетка готова', 'Bracket complete')}
            </>
          ) : picked > 0 ? <span className="tabular-nums">{tr(`Продолжить, ${picked} из ${progress!.total}`, `Continue, ${picked} of ${progress!.total}`)}</span> : tr('Заполнить сетку', 'Fill in bracket')}
        </Link>
      </motion.div>
    </div>
  );
};

// Открытых и идущих сеток нет: вместо пустого блока отсчёт дней до Australian Open
const AustralianOpenCountdown = ({ start, days }: { start: Date; days: number }) => {
  const t = useT();
  const { impact } = useHapticFeedback();
  const date = start.toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
  const month = `${String(start.getMonth() + 1).padStart(2, '0')}.${start.getFullYear()}`;
  return (
    <div style={AO_BG}
      className={`relative flex flex-col items-start justify-between overflow-hidden rounded-[20px] p-4 [--ao-scale:1.25] md:p-6 md:[--ao-scale:1.5] lg:rounded-[24px] lg:px-10 lg:py-8 lg:[--ao-scale:1.85] ${HERO_H}`}>
      <div className="flex items-center gap-2">
        <h3 className="text-[20px] font-bold leading-[26px] tracking-[-0.01em] text-pc-text lg:text-[28px] lg:leading-[34px] lg:tracking-[-0.02em]">Australian Open</h3>
        <SlamTag size="sm" />
      </div>
      <div>
        <p className="text-[40px] font-bold leading-[44px] tracking-[-0.02em] text-pc-text md:text-[56px] md:leading-[60px] lg:text-[72px] lg:leading-[76px]">
          {days > 0 ? daysText(days) : t('Сегодня', 'Today')}
        </p>
        <p className="text-[14px] font-medium leading-[20px] text-pc-text lg:text-[16px] lg:leading-[24px]">
          {days > 0 ? t(`до старта, ${date}`, `to go, starts ${date}`) : t('старт турнира', 'it starts')}
        </p>
      </div>
      <motion.div whileTap={PRESS}>
        <Link href={`/archive?month=${month}`} onClick={() => impact('light')}
          className={`flex h-12 min-w-[200px] items-center justify-center rounded-full px-7 text-[17px] font-bold leading-[22px] ${BTN_CHIP}`}>
          {t('Календарь', 'Calendar')}
        </Link>
      </motion.div>
    </div>
  );
};

export function BracketHero({ tournaments }: { tournaments: Tournament[] | null }) {
  const t = useT();
  const now = useNow();
  const progress = usePickProgress();
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const { selection } = useHapticFeedback();

  // Открытые сетки первыми, затем идущие турниры
  const slides = (tournaments || [])
    .filter((t) => t.status === 'ACTIVE' || t.status === 'CLOSED')
    .sort((a, b) => Number(b.status === 'ACTIVE') - Number(a.status === 'ACTIVE'));

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== index) { setIndex(i); selection(); }
  };

  const go = (i: number) => {
    const el = scroller.current;
    el?.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  const shell = `relative overflow-hidden rounded-[20px] bg-pc-surface lg:rounded-[24px] ${HERO_H}`;

  if (!tournaments) return <div className={`${shell} animate-pulse`} />;

  if (slides.length === 0) {
    const ao = nextAustralianOpen(tournaments, now);
    if (ao) return <AustralianOpenCountdown {...ao} />;
    return (
      <div className={`${shell} flex flex-col items-center justify-end px-4 pb-[46px] lg:items-start lg:justify-center lg:px-10 lg:pb-0`}>
        <p className="mb-3 text-[14px] font-medium leading-[20px] text-pc-muted lg:mb-6 lg:text-[16px]">{t('Новые сетки скоро откроются', 'New brackets open soon')}</p>
        <motion.div whileTap={PRESS}>
          <Link href="/archive" className={`flex h-12 min-w-[200px] items-center justify-center rounded-full px-7 text-[17px] font-bold leading-[22px] ${BTN_CHIP}`}>
            {t('Календарь', 'Calendar')}
          </Link>
        </motion.div>
      </div>
    );
  }

  return (
    <div className={shell}>
      <div ref={scroller} onScroll={onScroll}
        className="scrollbar-hide flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain">
        {slides.map((t) => <Slide key={t.id} t={t} now={now} progress={progress?.[t.id]} />)}
      </div>
      {slides.length > 1 && (
        <div className="absolute bottom-[12px] left-1/2 flex -translate-x-1/2 items-center gap-[2px] lg:bottom-6 lg:left-10 lg:translate-x-0">
          {slides.map((t, i) => (
            // Точка 5px, но зона нажатия 24px (кнопки перекрывают друг друга, чтобы точки стояли плотно, как в макете)
            <button key={t.id} type="button" aria-label={`${tr('Сетка', 'Bracket')} ${i + 1}: ${tournamentName(t.name)}`} aria-current={i === index}
              onClick={() => go(i)}
              className="group relative flex h-6 w-[9px] items-center justify-center rounded-full outline-none after:absolute after:-inset-x-[8px] after:inset-y-0 after:content-[''] focus-visible:ring-2 focus-visible:ring-pc-text">
              {/* Анимируем только transform и opacity: ширина — свойство раскладки */}
              <motion.span
                className={`block h-[5px] w-[5px] rounded-full transition-colors duration-150 ${i === index ? 'bg-pc-text' : 'bg-pc-text [@media(hover:hover)]:group-hover:bg-pc-lime'}`}
                initial={false}
                animate={{ scale: i === index ? 1.25 : 1, opacity: i === index ? 1 : 0.35 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
