'use client';

import Link from 'next/link';
import { Tournament } from '@/types';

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

// Заголовок секции: «Матчи дня 2/8 ··· Все >»
export const SectionHead = ({ title, extra, href, link, onLink }: {
  title: string; extra?: React.ReactNode; href: string; link: string; onLink?: () => void;
}) => (
  <div className="mb-3 flex items-center justify-between">
    <h2 className="flex items-baseline gap-2 text-[20px] font-bold leading-[26px] tracking-[-0.01em] text-pc-muted">
      {title}
      {extra}
    </h2>
    <Link href={href} onClick={onLink}
      className={`-mr-2 flex h-10 items-center rounded-full px-2 outline-none focus-visible:ring-2 focus-visible:ring-pc-text text-[15px] font-medium leading-[20px] text-pc-muted transition-colors duration-150 [@media(hover:hover)]:hover:text-pc-text`}>
      {link}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="ml-0.5 opacity-70" aria-hidden>
        <path d="M9 6l6 6-6 6" />
      </svg>
    </Link>
  </div>
);

// Карточка-поверхность: фон bg/surface, контур 1px тенью-кольцом (мягче жёсткой рамки и не занимает место) и блик сверху
export const SURFACE = 'bg-pc-surface shadow-[0_0_0_1px_rgba(190,215,255,0.08),inset_0_1px_0_0_rgba(255,255,255,0.06)]';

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
  if (d >= 2) return `${d} дн ${h} ч`;
  if (d === 1) return `${24 + h} ч ${mm} мин`;
  if (h > 0) return `${h} ч ${mm} мин`;
  return `${Math.max(mm, 1)} мин`;
}
