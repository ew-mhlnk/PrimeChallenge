'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Tournament } from '@/types';
import { useT } from '@/hooks/useT';
import { tr } from '@/lib/lang';

// Моушн главной по правилам из .claude/skills (Emil Kowalski):
// сильный ease-out для UI, короткие длительности, пружины без лишнего «отскока».
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const PRESS = { scale: 0.97, transition: { duration: 0.12, ease: EASE_OUT } };
export const SPRING = { type: 'spring' as const, duration: 0.35, bounce: 0.15 };


// Тур турнира → цвет тега (tour/atp, tour/wta из макета)
export function tourOf(t: Pick<Tournament, 'type' | 'tag' | 'name'>): 'ATP' | 'WTA' | null {
  const s = `${t.type || ''} ${t.tag || ''} ${t.name || ''}`.toUpperCase();
  if (s.includes('WTA')) return 'WTA';
  if (s.includes('ATP')) return 'ATP';
  return null;
}

export const TourTag = ({ tour, size = 'sm' }: { tour: 'ATP' | 'WTA' | null; size?: 'sm' | 'md' }) => {
  if (!tour) return null;
  const color = tour === 'WTA' ? 'bg-pc-wta' : 'bg-pc-atp';
  return size === 'sm' ? (
    <span className={`inline-flex h-4 items-center rounded-[4px] px-1 text-[10px] font-semibold leading-[12px] text-pc-text ${color}`}>{tour}</span>
  ) : (
    <span className={`inline-flex h-6 items-center rounded-[6px] px-2 text-[13px] font-semibold leading-[18px] text-pc-text ${color}`}>{tour}</span>
  );
};

// Тег Большого шлема
export const SlamTag = ({ size = 'md' }: { size?: 'sm' | 'md' }) => {
  const t = useT();
  return <span className={`inline-flex items-center bg-gradient-to-r from-[#FDF765] to-[#DAB07F] font-semibold text-pc-on-accent ${size === 'sm' ? 'h-4 rounded-[4px] px-1 text-[10px] leading-[12px]' : 'h-6 rounded-[6px] px-2 text-[13px] leading-[18px]'}`}>{t('ТБШ', 'SLAM')}</span>;
};

// Заголовок секции: «Матчи дня 2/8 ··· Все >»
export const SectionHead = ({ title, extra, href, link, onLink, className = '' }: {
  title: string; extra?: React.ReactNode; href?: string; link?: string; onLink?: () => void; className?: string;
}) => (
  <div className={`mb-3 flex h-[26px] items-center justify-between ${className}`}>
    <h2 className="flex items-baseline gap-2 text-[20px] font-bold leading-[26px] tracking-[-0.01em] text-pc-muted">
      {title}
      {extra}
    </h2>
    {href && link && <Link href={href} onClick={onLink}
      className={`-my-[7px] -mr-2 flex h-10 items-center rounded-full px-2 text-[15px] font-medium leading-[20px] ${TEXT_LINK}`}>
      {link}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="ml-0.5 opacity-70" aria-hidden>
        <path d="M9 6l6 6-6 6" />
      </svg>
    </Link>}
  </div>
);

// Карточка-поверхность: фон bg/surface, контур 1px тенью-кольцом (мягче жёсткой рамки и не занимает место) и блик сверху
export const SURFACE = 'bg-pc-surface shadow-[0_0_0_1px_rgba(190,215,255,0.08),inset_0_1px_0_0_rgba(255,255,255,0.06)]';

// Состояния. Hover только для мыши (на телефоне он «залипает» после тапа), нажатие для всех.
const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';
export const BTN_LIME = `bg-pc-lime text-pc-on-accent transition-colors duration-150 [@media(hover:hover)]:hover:bg-pc-lime-hover active:bg-pc-lime-press ${RING}`;
export const BTN_CHIP = `bg-pc-chip text-pc-text transition-colors duration-150 [@media(hover:hover)]:hover:bg-pc-chip-hover active:bg-pc-chip-press ${RING}`;
// Кликабельная карточка: фон светлеет, контур становится заметнее
export const CARD_LINK = `transition-[background-color,box-shadow] duration-150 [@media(hover:hover)]:hover:bg-pc-surface-hover [@media(hover:hover)]:hover:shadow-[0_0_0_1px_rgba(190,215,255,0.16),inset_0_1px_0_0_rgba(255,255,255,0.08)] active:bg-pc-surface-press ${RING}`;
export const TEXT_LINK = `transition-colors duration-150 text-pc-muted [@media(hover:hover)]:hover:text-pc-text active:text-pc-muted/70 ${RING}`;

// «dd.mm.yyyy HH:MM» по Москве → Date
export function parseMsk(s?: string): Date | null {
  const m = s?.match(/^(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})/);
  if (!m) return null;
  return new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00+03:00`);
}

export function untilText(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const mm = min % 60;
  if (d >= 2) return tr(`${d} дн ${h} ч`, `${d}d ${h}h`);
  if (d === 1) return tr(`${24 + h} ч ${mm} мин`, `${24 + h}h ${mm}min`);
  if (h > 0) return tr(`${h} ч ${mm} мин`, `${h}h ${mm}min`);
  return tr(`${Math.max(mm, 1)} мин`, `${Math.max(mm, 1)} min`);
}

// Пустое состояние: одна подпись и, если есть куда идти дальше, одна кнопка-чип 48 высотой.
// Везде одинаково: «Моя сетка», «Матчи дня», «Турниры недели», экран Дейли.
// bare — без своей карточки (на экране Дейли подпись стоит прямо на фоне, как в макете 05).
export const EmptyState = ({ text, action, bare, className = '' }: {
  text: string;
  action?: { label: string; href?: string; onClick?: () => void };
  bare?: boolean;
  className?: string;
}) => {
  const btn = `flex h-12 min-w-[200px] items-center justify-center rounded-full px-7 text-[17px] font-bold leading-[22px] ${BTN_CHIP}`;
  return (
    <div className={`flex flex-col items-center justify-center gap-4 text-center ${bare ? 'py-2' : `${SURFACE} rounded-[24px] px-6`} ${className}`}>
      <p className="text-pretty text-[15px] font-medium leading-[20px] text-pc-muted">{text}</p>
      {action && (
        <motion.div whileTap={PRESS}>
          {action.href
            ? <Link href={action.href} onClick={action.onClick} className={btn}>{action.label}</Link>
            : <button type="button" onClick={action.onClick} className={btn}>{action.label}</button>}
        </motion.div>
      )}
    </div>
  );
};
