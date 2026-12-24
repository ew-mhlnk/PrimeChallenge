'use client';

import { useEffect, useRef, useState } from 'react';
import { useT } from '@/hooks/useT';
import { monthName, monthShort, weekDays } from '@/lib/dates';

// Календарь в духе shadcn/ui, в цветах приложения:
// поверхность bg/surface, наведение bg/chip, выбранное brand/lime, приглушённое text/secondary.

const Chevron = ({ dir }: { dir: 'l' | 'r' }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={dir === 'l' ? 'M15 18L9 12L15 6' : 'M9 18L15 12L9 6'} />
  </svg>
);

const navBtn =
  'inline-flex h-7 w-7 items-center justify-center rounded-[10px] bg-pc-chip text-pc-text opacity-60 ' +
  'transition-[opacity,background-color,transform] duration-150 hover:bg-pc-chip hover:opacity-100 active:scale-[0.94] ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pc-text';

const cell =
  'inline-flex items-center justify-center rounded-[10px] text-[13px] font-medium tabular-nums ' +
  'transition-[background-color,color,transform] duration-150 active:scale-[0.94] ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pc-text';

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Сетка дней месяца (с хвостами соседних месяцев, неделя с понедельника) */
function monthGrid(view: Date): Date[] {
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const shift = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(first.getDate() - shift);
  const weeks = Math.ceil((shift + new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate()) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

export function DayCalendar({ selected, onSelect, marked }: {
  selected: Date;
  onSelect: (d: Date) => void;
  /** Дни, где что-то есть (точка под числом) */
  marked?: (d: Date) => boolean;
}) {
  const t = useT();
  const [view, setView] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));
  const today = new Date();
  const caption = `${monthName(view.getMonth())} ${view.getFullYear()}`;

  return (
    <div className="w-[276px] p-3">
      <div className="relative mb-3 flex h-7 items-center justify-center">
        <button type="button" aria-label={t('Предыдущий месяц', 'Previous month')} className={`${navBtn} absolute left-0`}
          onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}><Chevron dir="l" /></button>
        <span className="text-[14px] font-semibold capitalize text-pc-text">{caption}</span>
        <button type="button" aria-label={t('Следующий месяц', 'Next month')} className={`${navBtn} absolute right-0`}
          onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}><Chevron dir="r" /></button>
      </div>
      <div className="grid grid-cols-7 gap-y-1">
        {weekDays().map((w) => (
          <span key={w} className="flex h-8 w-9 items-center justify-center text-[12px] font-normal text-pc-muted/60">{w}</span>
        ))}
        {monthGrid(view).map((d) => {
          const outside = d.getMonth() !== view.getMonth();
          const isSel = sameDay(d, selected);
          const isToday = sameDay(d, today);
          return (
            <button key={d.toISOString()} type="button" onClick={() => onSelect(d)}
              aria-pressed={isSel} aria-current={isToday ? 'date' : undefined}
              className={`${cell} relative h-9 w-9
                ${isSel ? 'bg-pc-lime text-pc-on-accent hover:bg-pc-lime-hover'
                  : isToday ? 'bg-pc-chip text-pc-lime'
                  : outside ? 'text-pc-muted/30 hover:bg-pc-chip/60'
                  : 'text-pc-text hover:bg-pc-chip'}`}>
              {d.getDate()}
              {marked?.(d) && !isSel && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-pc-lime" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Выбор месяца: год со стрелками и сетка 3×4 */
export function MonthCalendar({ selected, onSelect, count }: {
  selected: { y: number; m: number };
  onSelect: (ym: { y: number; m: number }) => void;
  /** Сколько чего-то в месяце (показываем число, пустые приглушаем) */
  count?: (ym: { y: number; m: number }) => number;
}) {
  const t = useT();
  const [year, setYear] = useState(selected.y);
  const now = new Date();
  return (
    <div className="w-[264px] p-3">
      <div className="relative mb-3 flex h-7 items-center justify-center">
        <button type="button" aria-label={t('Предыдущий год', 'Previous year')} className={`${navBtn} absolute left-0`} onClick={() => setYear(year - 1)}><Chevron dir="l" /></button>
        <span className="text-[14px] font-semibold tabular-nums text-pc-text">{year}</span>
        <button type="button" aria-label={t('Следующий год', 'Next year')} className={`${navBtn} absolute right-0`} onClick={() => setYear(year + 1)}><Chevron dir="r" /></button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {Array.from({ length: 12 }, (_, i) => {
          const label = monthShort(i);
          const ym = { y: year, m: i + 1 };
          const isSel = selected.y === year && selected.m === i + 1;
          const isNow = now.getFullYear() === year && now.getMonth() === i;
          const n = count?.(ym) ?? 1;
          return (
            <button key={label} type="button" onClick={() => onSelect(ym)} aria-pressed={isSel} aria-current={isNow ? 'date' : undefined}
              className={`${cell} h-12 flex-col gap-0.5
                ${isSel ? 'bg-pc-lime text-pc-on-accent'
                  : isNow ? 'bg-pc-chip text-pc-lime'
                  : n ? 'text-pc-text hover:bg-pc-chip'
                  : 'text-pc-muted/30 hover:bg-pc-chip/60'}`}>
              <span>{label}</span>
              {count && <span className={`text-[10px] leading-none ${isSel ? 'text-pc-on-accent/70' : 'text-pc-muted/60'}`}>{n || ' '}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Всплывающее окно под кнопкой (как Popover в shadcn): закрывается по клику мимо и Esc */
export function Popover({ open, onClose, children, align = 'end' }: {
  open: boolean; onClose: () => void; children: React.ReactNode; align?: 'start' | 'end';
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.parentElement?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', esc); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ref} role="dialog"
      className={`popover-in absolute top-full z-50 mt-2 rounded-[16px] bg-pc-surface font-onest shadow-[0_0_0_1px_rgba(190,215,255,0.12),inset_0_1px_0_0_rgba(255,255,255,0.06)]
        ${align === 'end' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'}`}>
      {children}
    </div>
  );
}
