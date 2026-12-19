'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { EASE_OUT, PRESS, TourTag, parseMsk, tourOf, untilText } from './shared';

// «Моя сетка»: карусель открытых сеток. Таймер до закрытия и лаймовая кнопка по центру,
// точки пагинации внизу (макет: 01 Главная, блок 408×200).

function useNow(stepMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}

const Slide = ({ t, now }: { t: Tournament; now: number }) => {
  const { impact } = useHapticFeedback();
  const open = t.status === 'ACTIVE';
  const close = parseMsk(t.close);
  const left = close ? close.getTime() - now : null;
  const timer = open
    ? (left !== null && left > 0 ? `${untilText(left)} до закрытия` : 'Сетка открыта')
    : 'Прогнозы закрыты, турнир идёт';

  return (
    <div className="relative flex h-full w-full shrink-0 snap-center flex-col items-center justify-end overflow-hidden px-4 pb-[46px]">
      {t.image_url && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={t.image_url} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-pc-surface/30 via-pc-surface/80 to-pc-surface" />
        </>
      )}
      <div className="absolute left-4 right-4 top-4 flex items-center gap-2">
        <TourTag tour={tourOf(t)} />
        <span className="truncate text-[13px] font-semibold leading-[18px] text-pc-muted">{t.name}</span>
      </div>
      <p className="relative mb-3 text-[14px] font-medium leading-[20px] tabular-nums text-pc-muted">{timer}</p>
      <motion.div whileTap={PRESS} className="relative">
        <Link href={`/tournament/${t.id}`} onClick={() => impact('medium')}
          className={`flex h-12 min-w-[200px] items-center justify-center rounded-full px-7 text-[17px] font-bold leading-[22px] outline-none transition-[filter] duration-150 focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-surface [@media(hover:hover)]:hover:brightness-110 ${open ? 'bg-pc-lime text-pc-on-accent' : 'bg-pc-chip text-pc-text'}`}>
          {open ? 'Заполнить сетку' : 'Смотреть сетку'}
        </Link>
      </motion.div>
    </div>
  );
};

export function BracketHero({ tournaments }: { tournaments: Tournament[] | null }) {
  const now = useNow();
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

  const shell = 'relative h-[200px] overflow-hidden rounded-[20px] bg-pc-surface md:h-[240px] lg:h-[280px]';

  if (!tournaments) return <div className={`${shell} animate-pulse`} />;

  if (slides.length === 0) {
    return (
      <div className={`${shell} flex flex-col items-center justify-end px-4 pb-[46px]`}>
        <p className="mb-3 text-[14px] font-medium leading-[20px] text-pc-muted">Новые сетки скоро откроются</p>
        <motion.div whileTap={PRESS}>
          <Link href="/archive" className="flex h-12 min-w-[200px] items-center justify-center rounded-full bg-pc-chip px-7 text-[17px] font-bold leading-[22px] text-pc-text">
            Календарь
          </Link>
        </motion.div>
      </div>
    );
  }

  return (
    <div className={shell}>
      <div ref={scroller} onScroll={onScroll}
        className="scrollbar-hide flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain">
        {slides.map((t) => <Slide key={t.id} t={t} now={now} />)}
      </div>
      {slides.length > 1 && (
        <div className="absolute bottom-[12px] left-1/2 flex -translate-x-1/2 items-center gap-[2px]">
          {slides.map((t, i) => (
            // Точка 5px, но зона нажатия 24px (кнопки перекрывают друг друга, чтобы точки стояли плотно, как в макете)
            <button key={t.id} type="button" aria-label={`Сетка ${i + 1}: ${t.name}`} aria-current={i === index}
              onClick={() => go(i)}
              className="relative flex h-6 w-[9px] items-center justify-center rounded-full outline-none after:absolute after:-inset-x-[8px] after:inset-y-0 after:content-[''] focus-visible:ring-2 focus-visible:ring-pc-text">
              {/* Анимируем только transform и opacity: ширина — свойство раскладки */}
              <motion.span
                className="block h-[5px] w-[5px] rounded-full bg-pc-text"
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
