'use client';

import { useState } from 'react';
import { motion, AnimatePresence, PanInfo } from 'framer-motion';
import { BracketMatch, Tournament } from '@/types';
import { useClosedTournament } from '@/hooks/useClosedTournament';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BracketMatchCard, MatchPairs, RowStatus } from './BracketMatchCard';
import BracketHeader from './BracketHeader';
import RoundTabs from './RoundTabs';
import { EASE_OUT } from '../home/shared';
import { accentOf, roundLabel } from './theme';

// Результаты сетки, макет 03c: переключатель «Мой прогноз / Реальная сетка» и итог справа,
// угаданный игрок на лайме, неугаданный на красном с подсказкой, кто прошёл на самом деле.

const clean = (name: string | undefined | null) => {
  if (!name || name === 'TBD') return 'tbd';
  if (name.toLowerCase() === 'bye') return 'bye';
  const n = name.replace(/\s*\(.*?\)/g, '').replace(/[^a-zA-Zа-яА-Я0-9]/g, '').toLowerCase();
  return n || 'tbd';
};

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';

type View = 'mine' | 'real';

export default function ClosedBracket({ tournament }: { tournament: Tournament }) {
  const { tournament: loaded, userBracket, trueBracket, hasPicks, isLoading, selectedRound, setSelectedRound, rounds } = useClosedTournament(tournament.id.toString(), tournament);
  const { selection } = useHapticFeedback();
  const [direction, setDirection] = useState(0);
  const [view, setView] = useState<View>('mine');
  const accent = accentOf(tournament);

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-pc-base font-onest">
        <span className="size-8 animate-spin rounded-full border-2 border-pc-chip border-t-pc-text" aria-label="Загрузка" />
      </div>
    );
  }
  if (!selectedRound) return null;

  const changeRound = (next: string) => {
    const idx = rounds.indexOf(selectedRound);
    const nIdx = rounds.indexOf(next);
    if (idx === nIdx || nIdx < 0) return;
    selection();
    setDirection(nIdx > idx ? 1 : -1);
    setSelectedRound(next);
  };

  const onDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (Math.abs(info.offset.y) > Math.abs(info.offset.x)) return;
    const idx = rounds.indexOf(selectedRound);
    if (info.offset.x < -60 && idx < rounds.length - 1) changeRound(rounds[idx + 1]);
    else if (info.offset.x > 60 && idx > 0) changeRound(rounds[idx - 1]);
  };

  const showMine = hasPicks && view === 'mine';
  const displayBracket = showMine ? userBracket : trueBracket;
  const data = loaded || tournament;
  const points = data.score ?? 0;
  const correct = data.correct_picks ?? 0;
  const viewingOther = !!(data as { viewing_user_name?: string }).viewing_user_name;
  const finished = tournament.status === 'COMPLETED';

  const switchView = (v: View) => {
    if (v === view) return;
    selection();
    setView(v);
  };

  // Как в макете 03c: в каждом матче красится только мой выбор. Угадал победителя матча — лайм,
  // не угадал — красный с подсказкой, кто прошёл на самом деле. Пока матч не сыгран, выбор цвета тура.
  const statusOf = (name: string | null | undefined, pick: string, winner: string): RowStatus => {
    const c = clean(name);
    if (c === 'tbd' || c === 'bye') return 'tbd';
    if (!showMine || pick !== c) return 'default';
    if (winner === 'tbd') return 'selected';
    return winner === c ? 'correct' : 'incorrect';
  };

  const matches: BracketMatch[] = displayBracket[selectedRound] || [];
  const cards = matches.map((m) => {
    const trueMatch = trueBracket[selectedRound]?.find((x) => x.match_number === m.match_number);
    const winner = clean(trueMatch?.actual_winner);
    const loser: 1 | 2 | null = winner === 'tbd' ? null : clean(m.player1?.name) === winner ? 2 : clean(m.player2?.name) === winner ? 1 : null;
    const pick = clean(m.predicted_winner);
    const s1 = statusOf(m.player1?.name, pick, winner);
    const s2 = statusOf(m.player2?.name, pick, winner);
    const hint = (s: RowStatus) => (s === 'incorrect' ? trueMatch?.actual_winner ?? null : null);

    if (selectedRound === 'Champion') {
      return <BracketMatchCard key={m.id} isChampion accent={accent} player1={m.player1} p1Status={s1} p1Hint={hint(s1)} />;
    }
    return (
      <BracketMatchCard
        key={m.id}
        accent={accent}
        player1={m.player1}
        player2={m.player2}
        scores={trueMatch?.scores || []}
        p1Status={s1}
        p2Status={s2}
        p1Hint={hint(s1)}
        p2Hint={hint(s2)}
        loser={loser}
      />
    );
  });

  return (
    <div className="min-h-dvh overflow-x-clip bg-pc-base font-onest text-pc-text">
      <div className="mx-auto w-full max-w-[1280px] lg:grid lg:grid-cols-12 lg:gap-x-6 lg:px-8 lg:pb-16 lg:pt-10">
        <aside className="lg:col-span-4">
          <div className="lg:sticky lg:top-[104px]">
            <BracketHeader tournament={tournament} accent={accent} status={finished ? 'Турнир завершён' : 'Прогнозы закрыты'} />
            <div className="px-4 lg:px-0">
              <RoundTabs rounds={rounds} selected={selectedRound} onSelect={changeRound} accent={accent} />
            </div>
          </div>
        </aside>

        <main className="px-4 pb-16 lg:col-span-8 lg:px-0 lg:pb-0">
          {/* Итог и переключатель вида: на телефоне под разделителем, на компьютере на линии верха обложки */}
          {hasPicks && (
            <div className="mb-4 flex items-center justify-between gap-3 border-t border-pc-stroke pt-4 lg:h-[34px] lg:border-t-0 lg:pt-0">
              <div role="tablist" aria-label="Что показать" className="flex gap-2">
                {([['mine', viewingOther ? 'Прогноз' : 'Мой прогноз'], ['real', 'Реальная сетка']] as [View, string][]).map(([v, label]) => (
                  <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => switchView(v)}
                    className={`relative h-7 rounded-[8px] px-3 text-[12px] font-semibold leading-[16px] transition-colors duration-150 ${view === v ? 'text-pc-surface' : 'bg-pc-surface text-pc-text [@media(hover:hover)]:hover:bg-pc-surface-hover'} ${RING}`}>
                    {view === v && (
                      <motion.span layoutId="closed-view-pill" className="absolute inset-0 rounded-[8px] bg-pc-text" transition={{ type: 'spring', duration: 0.3, bounce: 0 }} />
                    )}
                    <span className="relative">{label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-start gap-2 text-right">
                <span className="flex flex-col items-center">
                  <span className="text-[28px] font-bold leading-[34px] tabular-nums">{points}</span>
                  <span className="text-[10px] font-semibold leading-[12px] text-pc-muted">{plural(points, 'Очко', 'Очка', 'Очков')}</span>
                </span>
                <span aria-hidden className="mt-[15px] size-1 rounded-full bg-pc-text" />
                <span className="flex flex-col items-center">
                  <span className="text-[28px] font-bold leading-[34px] tabular-nums">{correct}</span>
                  <span className="text-[10px] font-semibold leading-[12px] text-pc-muted">Угадано</span>
                </span>
              </div>
            </div>
          )}
          {!hasPicks && (
            <div className="mb-4 hidden h-[34px] items-center lg:flex">
              <h2 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{roundLabel(selectedRound)}</h2>
            </div>
          )}

          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={`${view}-${selectedRound}`}
              initial={{ opacity: 0, x: direction * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -24, transition: { duration: 0.12 } }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.15}
              dragDirectionLock
              onDragEnd={onDragEnd}
              className="touch-pan-y"
            >
              {cards.length > 0 ? (
                <MatchPairs connect={!['F', 'Champion'].includes(selectedRound)}>{cards}</MatchPairs>
              ) : (
                <p className="py-20 text-center text-[15px] text-pc-muted">В этом раунде нет матчей</p>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
