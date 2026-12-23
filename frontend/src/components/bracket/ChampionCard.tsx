'use client';

import { useState } from 'react';
import { motion, MotionConfig } from 'framer-motion';
import { Tournament } from '@/types';
import { SaveStatus } from '@/hooks/useActiveTournament';
import Sheet, { primaryBtn } from '../rooms/Sheet';
import { EASE_OUT } from '../home/shared';
import { Accent, splitFlag } from './theme';

// Финальный момент: сетка заполнена, показываем выбранного чемпиона. Цвет карточки — цвет тура.

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.28, ease: EASE_OUT, delay },
});

const NOTE: Record<SaveStatus, string> = {
  idle: 'Выбор можно менять, пока прогнозы открыты',
  saving: 'Сохраняем…',
  saved: 'Всё сохранено. Выбор можно менять, пока прогнозы открыты',
  error: 'Последний выбор не сохранился. Закрой карточку и нажми «Повторить»',
};

export default function ChampionCard({ open, onClose, champion, tournament, accent, status, total }: {
  open: boolean; onClose: () => void; champion: string; tournament: Tournament; accent: Accent; status: SaveStatus; total: number;
}) {
  const { code, name } = splitFlag(champion);
  const [broken, setBroken] = useState(false);

  return (
    <Sheet open={open} onClose={onClose} title="Сетка готова">
      <MotionConfig reducedMotion="user">
        <div className={`flex flex-col items-center rounded-[20px] px-5 py-8 text-center text-pc-text ${accent.grad}`}>
          <motion.span className="flex size-24 items-center justify-center overflow-hidden rounded-full bg-pc-text text-pc-on-accent shadow-[0_0_0_4px_rgba(242,245,250,0.9)]"
            initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', duration: 0.5, bounce: 0.3 }}>
            {code && !broken
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={`/flags/${code}.svg`} alt="" width={96} height={96} onError={() => setBroken(true)} className="size-full object-cover" />
              : <span aria-hidden className="text-[40px] font-bold leading-[44px]">{name.slice(0, 1)}</span>}
          </motion.span>
          <motion.p {...rise(0.08)} className="mt-5 text-[15px] font-semibold leading-[20px]">Твой чемпион</motion.p>
          <motion.p {...rise(0.12)} className="mt-1 w-full text-balance break-words text-[28px] font-bold leading-[34px] tracking-[-0.02em]">{name}</motion.p>
          <motion.p {...rise(0.16)} className="mt-3 text-[15px] font-medium leading-[20px] tabular-nums">{tournament.name}, прогнозов: {total}</motion.p>
        </div>
        <p role="status" className="mt-4 text-pretty text-center text-[14px] leading-[20px] text-pc-muted">{NOTE[status]}</p>
        <button type="button" autoFocus onClick={onClose} className={`${primaryBtn} mt-4`}>Отлично</button>
      </MotionConfig>
    </Sheet>
  );
}
