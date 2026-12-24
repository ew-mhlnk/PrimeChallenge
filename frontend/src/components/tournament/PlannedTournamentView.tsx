'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import BracketHeader from '../bracket/BracketHeader';
import { accentOf } from '../bracket/theme';
import { BTN_LIME, PRESS } from '../home/shared';
import { surfaceOf } from './CalendarCard';
import { descriptionOf, playerName, tournamentName } from '@/lib/names';
import { useT } from '@/hooks/useT';

// Анонс турнира, сетки ещё нет (макет 02): шапка с тегом «Скоро», строка «город · покрытие · фаворит»,
// описание и предложение пока сыграть в Дейли. На компьютере та же сетка 4 + 8 колонок, что у экрана сетки.

const cityOf = (name: string) => name.replace(/^[^\p{L}\d]+/u, '').trim();

const Meta = ({ icon, children }: { icon: string; children: React.ReactNode }) => (
  <span className="flex min-w-0 items-center gap-1.5 text-[14px] font-medium leading-[20px] text-pc-text">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={`/icons/bracket/${icon}.svg`} alt="" width={16} height={16} className="shrink-0" />
    <span className="truncate">{children}</span>
  </span>
);

export default function PlannedTournamentView({ tournament }: { tournament: Tournament }) {
  const t = useT();
  const { impact } = useHapticFeedback();
  const accent = accentOf(tournament);
  const description = descriptionOf(tournament);

  return (
    <div className="min-h-dvh overflow-x-clip bg-pc-base pb-16 font-onest text-pc-text">
      <div className="mx-auto w-full max-w-[1280px] lg:grid lg:grid-cols-12 lg:gap-x-6 lg:px-8 lg:pt-10">
        <aside className="lg:col-span-4">
          <BracketHeader tournament={tournament} accent={accent} badge={t('Скоро', 'Soon')} showInfo={false} />
        </aside>

        <main className="px-4 lg:col-span-8 lg:px-0">
          <h2 className="mb-4 hidden h-[34px] items-center text-[28px] font-bold leading-[34px] tracking-[-0.01em] lg:flex">{t('О турнире', 'About')}</h2>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 lg:pt-0">
            <Meta icon="pin">{cityOf(tournamentName(tournament.name))}</Meta>
            {tournament.surface && <Meta icon="flag">{surfaceOf(tournament.surface)!.label}</Meta>}
            {tournament.defending_champion && <Meta icon="star">{playerName(tournament.defending_champion)}</Meta>}
          </div>

          {description && (
            <p className="mt-4 max-w-[65ch] text-[16px] leading-[24px] text-pc-muted [text-wrap:pretty]">{description}</p>
          )}

          <div className={`mt-12 flex flex-col items-center gap-4 px-4 text-center lg:mt-8 lg:rounded-[24px] lg:py-10 lg:bg-pc-surface lg:shadow-[0_0_0_1px_rgba(190,215,255,0.08),inset_0_1px_0_0_rgba(255,255,255,0.06)]`}>
            <p className="max-w-[320px] text-[15px] font-medium leading-[20px] text-pc-muted [text-wrap:balance]">
              {t('Сетка ещё неизвестна. Ставь на матчи дня в Дейли', 'The draw isn’t out yet. Pick today’s winners in Daily')}
            </p>
            <motion.div whileTap={PRESS}>
              <Link href="/daily" onClick={() => impact('medium')}
                className={`flex h-12 w-[200px] items-center justify-center rounded-full text-[17px] font-bold leading-[22px] ${BTN_LIME}`}>
                {t('Дейли', 'Daily')}
              </Link>
            </motion.div>
          </div>
        </main>
      </div>
    </div>
  );
}
