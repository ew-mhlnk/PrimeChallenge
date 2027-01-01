'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { BracketMatch, Tournament } from '@/types';
import { useClosedTournament } from '@/hooks/useClosedTournament';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BracketMatchCard, RowStatus } from './BracketMatchCard';
import RoundsTrack from './RoundsTrack';
import BracketHeader from './BracketHeader';
import RoundTabs from './RoundTabs';
import { useH2HSheet } from '../h2h/H2H';
import { useDrawH2H } from '@/hooks/useH2H';
import { accentOf, roundLabel } from './theme';
import { plural } from '@/lib/plural';
import { useT } from '@/hooks/useT';

// Результаты сетки, макет 03c: переключатель «Мой прогноз / Реальная сетка» и итог справа,
// угаданный игрок на лайме, неугаданный на красном с подсказкой, кто прошёл на самом деле.

// \u200b и \u200c: невидимый номер места, по нему различаются два «Квалифаера» (backend/services/qualifiers.py)
const clean = (name: string | undefined | null) => {
  if (!name || name === 'TBD') return 'tbd';
  if (name.toLowerCase() === 'bye') return 'bye';
  const n = name.replace(/\s*\(.*?\)/g, '').replace(/[^a-zA-Zа-яА-Я0-9\u200b\u200c]/g, '').toLowerCase();
  return n || 'tbd';
};

const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';

type View = 'mine' | 'real';

export default function ClosedBracket({ tournament }: { tournament: Tournament }) {
  const t = useT();
  const { userBracket, trueBracket, hasPicks, selectedRound, setSelectedRound, rounds } = useClosedTournament(tournament);
  const { selection } = useHapticFeedback();
  const [view, setView] = useState<View>('mine');
  const accent = accentOf(tournament);
  const metOf = useDrawH2H(tournament.id);
  const h2hSheet = useH2HSheet();

  if (!selectedRound) return null;

  const changeRound = (next: string) => {
    const idx = rounds.indexOf(selectedRound);
    const nIdx = rounds.indexOf(next);
    if (idx === nIdx || nIdx < 0) return;
    selection();
    setSelectedRound(next);
  };

  const showMine = hasPicks && view === 'mine';
  const displayBracket = showMine ? userBracket : trueBracket;
  const data = tournament;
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

  const renderCard = (round: string, m: BracketMatch) => {
    const trueMatch = trueBracket[round]?.find((x) => x.match_number === m.match_number);
    const winner = clean(trueMatch?.actual_winner);
    const loser: 1 | 2 | null = winner === 'tbd' ? null : clean(m.player1?.name) === winner ? 2 : clean(m.player2?.name) === winner ? 1 : null;
    const pick = clean(m.predicted_winner);
    const s1 = statusOf(m.player1?.name, pick, winner);
    const s2 = statusOf(m.player2?.name, pick, winner);
    const hint = (s: RowStatus) => (s === 'incorrect' ? trueMatch?.actual_winner ?? null : null);

    if (round === 'Champion') {
      return <BracketMatchCard isChampion accent={accent} player1={m.player1} p1Status={s1} p1Hint={hint(s1)} />;
    }
    const met = metOf(m.player1?.name, m.player2?.name);
    return (
      <BracketMatchCard
        accent={accent}
        h2h={met && { wins: met.wins, onOpen: () => h2hSheet.open(met, m.player1.name, m.player2.name) }}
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
  };

  return (
    <div className="min-h-dvh overflow-x-clip bg-pc-base font-onest text-pc-text">
      <div className="mx-auto w-full max-w-[1280px] lg:grid lg:grid-cols-12 lg:gap-x-6 lg:px-8 lg:pb-16 lg:pt-10">
        <aside className="lg:col-span-4">
          <div className="lg:sticky lg:top-[104px]">
            <BracketHeader tournament={tournament} accent={accent} status={finished ? t('Турнир завершён', 'Tournament finished') : t('Прогнозы закрыты', 'Picks closed')} />
            <div className="px-4 lg:px-0">
              <RoundTabs rounds={rounds} selected={selectedRound} onSelect={changeRound} accent={accent} />
            </div>
          </div>
        </aside>

        <main className="px-4 pb-16 lg:col-span-8 lg:px-0 lg:pb-0">
          {/* Итог и переключатель вида: на телефоне под разделителем, на компьютере на линии верха обложки */}
          {hasPicks && (
            <div className="mb-4 flex items-center justify-between gap-3 border-t border-pc-stroke pt-4 lg:h-[34px] lg:border-t-0 lg:pt-0">
              <div role="tablist" aria-label={t('Что показать', 'What to show')} className="flex gap-2">
                {([['mine', viewingOther ? t('Прогноз', 'Picks') : t('Мой прогноз', 'My picks')], ['real', t('Реальная сетка', 'Real draw')]] as [View, string][]).map(([v, label]) => (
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
                  <span className="text-[10px] font-semibold leading-[12px] text-pc-muted">{t(plural(points, 'Очко', 'Очка', 'Очков'), points === 1 ? 'Point' : 'Points')}</span>
                </span>
                <span aria-hidden className="mt-[15px] size-1 rounded-full bg-pc-text" />
                <span className="flex flex-col items-center">
                  <span className="text-[28px] font-bold leading-[34px] tabular-nums">{correct}</span>
                  <span className="text-[10px] font-semibold leading-[12px] text-pc-muted">{t('Угадано', 'Correct')}</span>
                </span>
              </div>
            </div>
          )}
          {!hasPicks && (
            <div className="mb-4 hidden h-[34px] items-center lg:flex">
              <h2 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{roundLabel(selectedRound)}</h2>
            </div>
          )}

          <RoundsTrack
            rounds={rounds}
            active={selectedRound}
            matchesOf={(r) => displayBracket[r] || []}
            keyOf={(m) => m.id}
            renderCard={renderCard}
            connect={(r) => !['F', 'Champion'].includes(r)}
            onSwipe={(dir) => { const i = rounds.indexOf(selectedRound) + dir; if (i >= 0 && i < rounds.length) changeRound(rounds[i]); }}
            empty={<p className="py-20 text-center text-[15px] text-pc-muted">{t('В этом раунде пока нет матчей', 'No matches in this round yet')}</p>}
          />
        </main>
      </div>
      {h2hSheet.sheet}
    </div>
  );
}
