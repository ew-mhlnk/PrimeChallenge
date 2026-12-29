'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, MotionConfig, PanInfo } from 'framer-motion';
import { EASE_OUT } from '../home/shared';

// Раунды стоят колонками в одной ленте, как настоящая сетка.
// Колонка следующего раунда разрежена: её матч стоит по центру между двумя матчами,
// из которых выходят игроки. При переходе лента едет влево, а разреженная колонка
// сжимается в плотный список (то самое «сужение»). Анимируются только transform и opacity.

const CARD_H = 136; // 16 + 48 + 8 + 48 + 16
export const NOTE_CARD_H = CARD_H + 26; // с подписью над игроками: 18 + 8
const GAP = 12;
const COL_GAP = 24;
const MOVE = { duration: 0.45, ease: EASE_OUT };

type Props<M> = {
  rounds: string[];
  active: string;
  matchesOf: (round: string) => M[];
  keyOf: (m: M) => string;
  renderCard: (round: string, m: M) => React.ReactNode;
  // Скобка справа от пары: в финале и у чемпиона не нужна
  connect: (round: string) => boolean;
  onSwipe: (dir: 1 | -1) => void;
  empty?: React.ReactNode;
  cardH?: number;
};

export default function RoundsTrack<M>({ rounds, active, matchesOf, keyOf, renderCard, connect, onSwipe, empty, cardH = CARD_H }: Props<M>) {
  const PITCH = cardH + GAP;
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // При смене раунда возвращаемся к началу сетки, если ушли ниже
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const top = boxRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollBy({ top: top - 140, behavior: 'smooth' });
  }, [active]);

  const a = Math.max(0, rounds.indexOf(active));
  // На широком экране видно два раунда рядом: текущий и следующий
  const cols = width >= 720 && a < rounds.length - 1 ? 2 : 1;
  const colW = width ? (width - (cols - 1) * COL_GAP) / cols : 0;
  const step = colW + COL_GAP;

  const yOf = (c: number, i: number) => {
    const d = c - a;
    if (d <= 0) return i * PITCH;
    const k = 2 ** d;
    return i * PITCH * k + ((k - 1) * PITCH) / 2;
  };

  const activeCount = matchesOf(active).length;
  const height = Math.max(activeCount, 1) * PITCH - GAP;

  const onPanEnd = (_: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) => {
    if (Math.abs(info.offset.y) > Math.abs(info.offset.x) || Math.abs(info.offset.x) < 60) return;
    onSwipe(info.offset.x < 0 ? 1 : -1);
  };

  return (
    <MotionConfig reducedMotion="user">
      <motion.div ref={boxRef} onPanEnd={onPanEnd} className="relative touch-pan-y overflow-x-clip" style={{ height }}>
        {activeCount === 0 && empty}
        {width > 0 && (
          <motion.div className="absolute inset-y-0 left-0" initial={false} animate={{ x: -a * step }} transition={MOVE} style={{ width: rounds.length * step }}>
            {rounds.map((r, c) => {
              const d = c - a;
              // Далёкие раунды не рисуем: их не видно, а матчей в них много
              if (d < -1 || d > cols) return null;
              const list = matchesOf(r);
              const showLines = connect(r) && d >= 0 && d < cols;
              return (
                <div key={r} className="absolute top-0" style={{ left: c * step, width: colW }} aria-hidden={d < 0 || d >= cols}>
                  {list.map((m, i) => (
                    <motion.div key={keyOf(m)} className="absolute inset-x-0 top-0 pr-4" initial={false}
                      animate={{ y: yOf(c, i), opacity: d < 0 || d >= cols ? 0.35 : 1 }} transition={MOVE}
                      style={{ pointerEvents: d < 0 || d >= cols ? 'none' : undefined }}>
                      {renderCard(r, m)}
                    </motion.div>
                  ))}
                  {showLines && list.map((m, i) => {
                    if (i % 2 || i + 1 >= list.length) return null;
                    const top = yOf(c, i) + cardH / 2;
                    const span = yOf(c, i + 1) - yOf(c, i);
                    return (
                      // Скобки появляются, когда колонка встала на место: их высота не анимируется
                      <motion.span key={`l-${a}-${keyOf(m)}`} aria-hidden initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }} transition={{ duration: 0.2, delay: 0.3 }}
                        className="pointer-events-none absolute right-[6px] w-2.5 rounded-r-[10px] border border-l-0 border-pc-text/70"
                        style={{ top, height: span }}>
                        <span className="absolute -right-[5px] top-1/2 size-[9px] -translate-y-1/2 rounded-full bg-pc-text" />
                      </motion.span>
                    );
                  })}
                </div>
              );
            })}
          </motion.div>
        )}
      </motion.div>
    </MotionConfig>
  );
}
