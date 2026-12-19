'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BracketMatch, Tournament } from '@/types';
import { useActiveTournament } from '@/hooks/useActiveTournament';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BracketMatchCard, RowStatus } from './BracketMatchCard';
import RoundsTrack from './RoundsTrack';
import BracketHeader from './BracketHeader';
import RoundTabs from './RoundTabs';
import { EASE_OUT, BTN_LIME, PRESS } from '../home/shared';
import { accentOf, roundLabel } from './theme';

// Заполнение сетки, макеты 03a (WTA, фиолетовый) и 03b (ATP, синий).
// Телефон: шапка, вкладки раундов, матчи, «Сохранить» внизу поверх.
// Компьютер: общая сетка 12 колонок, шапка и вкладки слева на 4, матчи справа на 8.

const SaveButton = ({ onClick, status, picked, total }: { onClick: () => void; status: 'idle' | 'loading' | 'success'; picked: number; total: number }) => (
  <motion.button
    type="button"
    whileTap={status === 'idle' ? PRESS : undefined}
    onClick={onClick}
    disabled={status !== 'idle'}
    aria-label={total > 0 ? `Сохранить, заполнено ${picked} из ${total}` : 'Сохранить'}
    className={`pointer-events-auto flex h-12 w-[200px] items-center justify-center gap-2 rounded-full text-[17px] font-bold leading-[22px] shadow-[0_8px_24px_rgba(11,14,20,0.6)] ${BTN_LIME}`}
  >
    <AnimatePresence mode="wait" initial={false}>
      {status === 'idle' && (
        <motion.span key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="flex items-baseline gap-2">
          Сохранить
          {total > 0 && <span className="text-[13px] font-semibold tabular-nums text-pc-on-accent/60">{picked}/{total}</span>}
        </motion.span>
      )}
      {status === 'loading' && (
        <motion.span key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
          className="size-5 animate-spin rounded-full border-2 border-pc-on-accent/30 border-t-pc-on-accent" aria-label="Сохраняем" />
      )}
      {status === 'success' && (
        <motion.span key="success" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2, ease: EASE_OUT }} className="flex items-center gap-2">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Сохранено
        </motion.span>
      )}
    </AnimatePresence>
  </motion.button>
);

const clean = (name: string | undefined | null) => (!name || name === 'TBD' || name.toLowerCase() === 'bye' ? 'tbd' : name);

export default function ActiveBracket({ tournament }: { tournament: Tournament }) {
  const { bracket, isLoading, selectedRound, setSelectedRound, rounds, handlePick, savePicks, saveStatus } = useActiveTournament(tournament.id.toString());
  const { impact, notification, selection } = useHapticFeedback();
  const accent = accentOf(tournament);

  useEffect(() => {
    if (saveStatus === 'success') notification('success');
  }, [saveStatus, notification]);

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-pc-base font-onest">
        <span className="size-8 animate-spin rounded-full border-2 border-pc-chip border-t-pc-text" aria-label="Загрузка" />
      </div>
    );
  }
  if (!selectedRound) return null;

  // Сколько матчей раунда уже с выбранным победителем. Champion следует из финала и не считается.
  const done: Record<string, boolean> = {};
  let pickedTotal = 0;
  let matchesTotal = 0;
  let roundPicked = 0;
  rounds.forEach((r) => {
    if (r === 'Champion') return;
    const ms = bracket[r] || [];
    const picked = ms.filter((m) => !!m.predicted_winner).length;
    done[r] = ms.length > 0 && picked >= ms.length;
    if (r === selectedRound) roundPicked = picked;
    pickedTotal += picked;
    matchesTotal += ms.length;
  });
  const roundTotal = selectedRound === 'Champion' ? 0 : (bracket[selectedRound] || []).length;

  const changeRound = (next: string) => {
    const idx = rounds.indexOf(selectedRound);
    const nIdx = rounds.indexOf(next);
    if (idx === nIdx || nIdx < 0) return;
    selection();
    setSelectedRound(next);
  };

  const pick = (round: string, matchId: string, player: string) => {
    if (player === 'TBD' || player === 'Bye') return;
    impact('light');
    handlePick(round, matchId, player);
  };

  const save = () => { impact('medium'); savePicks(); };
  const renderCard = (round: string, m: BracketMatch) => {
    const myPick = m.predicted_winner;
    const status = (name: string | null | undefined): RowStatus => {
      if (!name || name === 'TBD') return 'tbd';
      return clean(myPick) === clean(name) ? 'selected' : 'default';
    };
    if (round === 'Champion') {
      return <BracketMatchCard isChampion accent={accent} player1={m.player1} p1Status={status(m.player1?.name)} />;
    }
    return (
      <BracketMatchCard
        accent={accent}
        player1={m.player1}
        player2={m.player2}
        scores={m.scores || []}
        p1Status={status(m.player1?.name)}
        p2Status={status(m.player2?.name)}
        onP1Click={() => pick(round, m.id, m.player1.name)}
        onP2Click={() => pick(round, m.id, m.player2.name)}
      />
    );
  };

  return (
    <div className="min-h-dvh overflow-x-clip bg-pc-base font-onest text-pc-text">
      <div className="mx-auto w-full max-w-[1280px] lg:grid lg:grid-cols-12 lg:gap-x-6 lg:px-8 lg:pb-16 lg:pt-10">
        <aside className="lg:col-span-4">
          <div className="lg:sticky lg:top-[104px]">
            <BracketHeader tournament={tournament} accent={accent} />
            <div className="px-4 lg:px-0">
              <RoundTabs rounds={rounds} selected={selectedRound} onSelect={changeRound} accent={accent} done={done} />
            </div>
            <div className="hidden lg:block">
              <SaveButton onClick={save} status={saveStatus} picked={pickedTotal} total={matchesTotal} />
            </div>
          </div>
        </aside>

        <main className="px-4 pb-[112px] pt-4 lg:col-span-8 lg:px-0 lg:pb-0 lg:pt-0">
          {/* Компьютер: заголовок раунда на одной линии с верхом обложки */}
          <div className="mb-4 hidden h-[34px] items-baseline justify-between lg:flex">
            <h2 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{roundLabel(selectedRound)}</h2>
            {roundTotal > 0 && (
              <span className="text-[15px] font-medium leading-[20px] tabular-nums text-pc-muted">Выбрано {roundPicked} из {roundTotal}</span>
            )}
          </div>

          <RoundsTrack
            rounds={rounds}
            active={selectedRound}
            matchesOf={(r) => bracket[r] || []}
            keyOf={(m) => m.id}
            renderCard={renderCard}
            connect={(r) => !['F', 'Champion'].includes(r)}
            onSwipe={(dir) => { const i = rounds.indexOf(selectedRound) + dir; if (i >= 0 && i < rounds.length) changeRound(rounds[i]); }}
            empty={<p className="py-20 text-center text-[15px] text-pc-muted">В этом раунде пока нет матчей</p>}
          />
        </main>
      </div>

      {/* Телефон: кнопка поверх списка, под ней затемнение, чтобы карточки не спорили с ней */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center bg-gradient-to-t from-pc-base via-pc-base/80 to-transparent pb-[calc(16px+env(safe-area-inset-bottom))] pt-10 lg:hidden">
        <SaveButton onClick={save} status={saveStatus} picked={pickedTotal} total={matchesTotal} />
      </div>
    </div>
  );
}
