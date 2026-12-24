'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { EASE_OUT, parseMsk } from '../home/shared';
import { Accent, closeText } from './theme';
import { useT } from '@/hooks/useT';
import { surfaceOf } from '../tournament/CalendarCard';
import { descriptionOf, tournamentName } from '@/lib/names';

// Шапка экрана сетки по макету 03a/03b: обложка с затемнением, название капсом,
// строка тегов с таймером и кнопкой «инфо», под ней разделитель.

const imageUrl = (url?: string) => (!url ? null : url.startsWith('http') || url.startsWith('/') ? url : `/tournaments/${url}`);

function useNow(stepMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}

const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';

export default function BracketHeader({ tournament, accent, status, badge, showInfo = true }: {
  tournament: Tournament; accent: Accent; status?: string; badge?: string; showInfo?: boolean;
}) {
  const t = useT();
  const name = tournamentName(tournament.name);
  const description = descriptionOf(tournament);
  const router = useRouter();
  const { impact } = useHapticFeedback();
  const [info, setInfo] = useState(false);
  const now = useNow();
  const src = imageUrl(tournament.image_url);

  const close = parseMsk(tournament.close);
  const left = close ? close.getTime() - now : null;
  const timer = status ?? (left !== null && left > 0 ? t(`До закрытия: ${closeText(left)}`, `Closes in ${closeText(left)}`) : null);

  return (
    <header>
      {/* Обложка: 247px в макете, на компьютере карточкой со скруглением */}
      <div className="relative h-[248px] overflow-hidden bg-pc-surface lg:rounded-[24px]">
        {src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
        )}
        <div className="absolute inset-x-0 bottom-0 h-[176px] bg-gradient-to-b from-pc-base/20 via-pc-base/70 to-pc-base" />
        <button
          type="button"
          aria-label={t('Назад', 'Back')}
          onClick={() => { impact('light'); router.back(); }}
          className={`absolute left-4 top-4 flex size-10 items-center justify-center rounded-full bg-pc-base/40 text-pc-text backdrop-blur-md transition-[background-color,transform] duration-150 [@media(hover:hover)]:hover:bg-pc-base/60 active:scale-[0.97] ${RING}`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 19l-7-7 7-7" /></svg>
        </button>
        <h1 className={`absolute inset-x-4 bottom-3 line-clamp-2 font-black uppercase tracking-[-0.01em] text-pc-text [text-wrap:balance] ${name.length > 14 ? 'text-[32px] leading-[36px]' : 'text-[40px] leading-[44px]'}`}>
          {name}
        </h1>
      </div>

      <div className="mx-4 flex h-11 items-center gap-2 border-b border-pc-stroke lg:mx-0">
        <span className={`inline-flex h-6 items-center rounded-[6px] px-2 text-[13px] font-semibold leading-[18px] ${accent.labelCls}`}>{accent.label}</span>
        {tournament.surface && (
          <span className="inline-flex h-6 items-center rounded-[6px] bg-pc-chip px-2 text-[13px] font-semibold leading-[18px] text-pc-text">{surfaceOf(tournament.surface)!.label}</span>
        )}
        {badge && (
          <span className="inline-flex h-6 items-center rounded-[6px] bg-pc-chip px-2 text-[13px] font-semibold leading-[18px] text-pc-text">{badge}</span>
        )}
        {!badge && timer && <span className="min-w-0 truncate text-[14px] font-medium leading-[20px] tabular-nums text-pc-muted">{timer}</span>}
        {showInfo && description && (
          <button
            type="button"
            aria-label={t('О турнире', 'About the tournament')}
            aria-expanded={info}
            onClick={() => { impact('light'); setInfo((v) => !v); }}
            className={`-mr-2.5 ml-auto flex size-10 shrink-0 items-center justify-center rounded-full transition-[background-color,opacity] duration-150 [@media(hover:hover)]:hover:bg-pc-chip ${info ? 'opacity-100' : 'opacity-90'} ${RING}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/bracket/info.svg" alt="" width={20} height={20} />
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {showInfo && info && description && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="px-4 text-[15px] leading-[22px] text-pc-muted [text-wrap:pretty] lg:px-0"
          >
            <span className="block pt-4">{description}</span>
          </motion.p>
        )}
      </AnimatePresence>
    </header>
  );
}
