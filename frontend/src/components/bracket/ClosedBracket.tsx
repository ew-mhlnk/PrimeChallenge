'use client';

import { useState } from 'react';
import { motion, AnimatePresence, Variants, PanInfo } from 'framer-motion';
import styles from './Bracket.module.css';
import { BracketMatch, Tournament } from '@/types';
import { useClosedTournament } from '@/hooks/useClosedTournament';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BracketMatchCard } from './BracketMatchCard';
import { TournamentHero } from '../tournament/TournamentHero';

const variants: Variants = {
  enter: (direction: number) => ({ x: direction > 0 ? 50 : -50, opacity: 0, scale: 0.95 }),
  center: { x: 0, opacity: 1, scale: 1, position: 'relative' },
  exit: (direction: number) => ({ x: direction < 0 ? 50 : -50, opacity: 0, scale: 0.95, position: 'absolute', top: 0, left: 0, width: '100%' })
};

const clean = (name: string | undefined | null) => {
    if (!name || name === 'TBD') return "tbd";
    if (name.toLowerCase() === 'bye') return "bye";
    let n = name.replace(/\s*\(.*?\)/g, '');
    n = n.replace(/[^a-zA-Zа-яА-Я0-9]/g, '').toLowerCase();
    return n || "tbd";
};

const plural = (n: number, one: string, few: string, many: string) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
};

type View = 'mine' | 'real';

interface ClosedBracketProps {
    tournament: Tournament;
}

export default function ClosedBracket({ tournament }: ClosedBracketProps) {
  const { tournament: loaded, userBracket, trueBracket, hasPicks, isLoading, selectedRound, setSelectedRound, rounds } = useClosedTournament(tournament.id.toString(), tournament);
  
  const { selection } = useHapticFeedback();
  const [direction, setDirection] = useState(0);
  const [view, setView] = useState<View>('mine');

  if (isLoading) return <div className="flex justify-center pt-20 text-[#5F6067]">Загрузка...</div>;
  if (!selectedRound) return null;

  let winnerName: string | null = null;
  if (trueBracket['Champion']?.[0]) {
      winnerName = trueBracket['Champion'][0].player1?.name || null;
  }
  if (!winnerName && tournament.status === 'COMPLETED' && tournament.true_draws) {
       const w = tournament.true_draws.find(d => d.round === 'Champion');
       if (w && w.winner) winnerName = w.winner;
  }

  const changeRound = (newRound: string) => {
    const idx = rounds.indexOf(selectedRound);
    const nIdx = rounds.indexOf(newRound);
    if (idx === nIdx) return;
    selection();
    setDirection(nIdx > idx ? 1 : -1);
    setSelectedRound(newRound);
  };

  const handleDragEnd = (event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const idx = rounds.indexOf(selectedRound);
    if (Math.abs(info.offset.y) > Math.abs(info.offset.x)) return;
    if (info.offset.x < -50 && idx < rounds.length - 1) changeRound(rounds[idx + 1]);
    else if (info.offset.x > 50 && idx > 0) changeRound(rounds[idx - 1]);
  };

  // «Мой прогноз» — сетка пользователя с раскраской угадал/не угадал, «Реальная сетка» — как сыграли на самом деле
  const showMine = hasPicks && view === 'mine';
  const displayBracket = showMine ? userBracket : trueBracket;
  const data = loaded || tournament;
  const points = data.score ?? 0;
  const correct = data.correct_picks ?? 0;
  const viewingOther = !!(data as { viewing_user_name?: string }).viewing_user_name;

  const switchView = (v: View) => {
    if (v === view) return;
    selection();
    setView(v);
  };

  return (
    <div className={styles.container}>
      <div className={styles.side}>
      <div className={styles.heroCard}><TournamentHero tournament={tournament} winnerName={winnerName} /></div>

      {hasPicks && (
        <div className={styles.summaryBar}>
          <div role="tablist" aria-label="Что показать" className="relative flex shrink-0 rounded-full bg-[#1C1C1E] p-[3px]">
            {([['mine', viewingOther ? 'Прогноз' : 'Мой прогноз'], ['real', 'Реальная сетка']] as [View, string][]).map(([v, label]) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => switchView(v)}
                className={`relative h-[30px] rounded-full px-3.5 text-[13px] font-semibold transition-colors duration-200 active:scale-[0.97] ${view === v ? 'text-white' : 'text-[#5F6067]'}`}
              >
                {view === v && (
                  <motion.span layoutId="closed-view-pill" className="absolute inset-0 rounded-full bg-[#2C2C2E]" transition={{ type: 'spring', duration: 0.3, bounce: 0 }} />
                )}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
          <div className="flex min-w-0 flex-col items-end leading-tight">
            <span className="text-[17px] font-bold tabular-nums text-white">{points} <span className="text-[13px] font-medium text-[#8E8E93]">{plural(points, 'очко', 'очка', 'очков')}</span></span>
            <span className="text-[11px] font-medium tabular-nums text-[#5F6067]">угадано: {correct}</span>
          </div>
        </div>
      )}

      <div className={styles.roundsContainer}>
        {rounds.map((round) => (
          <button key={round} onClick={() => changeRound(round)} className={`${styles.roundButton} ${selectedRound === round ? styles.activeRound : ''}`}>{round}</button>
        ))}
      </div>

      </div>

      <div className={`${styles.bracketWindow} ${['SF', 'F', 'Champion'].includes(selectedRound) ? styles.bracketWindowCompact : styles.bracketWindowFull}`}>
        <div className={styles.scrollArea}>
          <AnimatePresence initial={false} custom={direction} mode="popLayout">
            <motion.div
              key={selectedRound} custom={direction} variants={variants} initial="enter" animate="center" exit="exit" transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }}
              layout drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.2} dragDirectionLock={true} onDragEnd={handleDragEnd}
              className={styles.sliderWrapper}
            >
              {displayBracket[selectedRound]?.length > 0 ? (
                displayBracket[selectedRound].map((match: BracketMatch) => {
                  
                  const trueMatch = trueBracket[selectedRound]?.find(m => m.match_number === match.match_number);
                  const scores = trueMatch?.scores || []; 

                  const uP1 = match.player1;
                  const uP2 = match.player2;

                  // === ЛОГИКА СТАТУСОВ ===
                  const getStatus = (playerName: string | null | undefined, slotStatus: string | undefined, isUserPick: boolean) => {
                      const safeName = playerName || 'TBD';
                      const cleanName = clean(safeName);
                      
                      // 0. Без прогнозов или режим «Реальная сетка»
                      if (!showMine) {
                          if (cleanName === 'bye' || cleanName === 'tbd') return 'tbd';
                          return 'default';
                      }
                      
                      if (cleanName === 'bye' || cleanName === 'tbd') return 'tbd';
                      
                      // 1. СТАРТОВЫЙ РАУНД -> НЕЙТРАЛЬНЫЙ или СИНИЙ
                      // Здесь мы еще ничего не "угадали", мы просто сделали ставку.
                      // Поэтому Correct быть не может, только Selected или Default.
                      const isFirstRound = rounds.length > 0 && selectedRound === rounds[0];
                      if (isFirstRound) {
                          if (isUserPick) return 'selected'; // Синий (мой выбор)
                          return 'default'; // Серый (не выбрал)
                      }

                      // 2. СЛЕДУЮЩИЕ РАУНДЫ
                      
                      // A. Игрок стоит в слоте ПРАВИЛЬНО (совпадает с реальностью)
                      // Значит, пользователь угадал предыдущий матч. Это УСПЕХ.
                      // Красим в ЗЕЛЕНЫЙ, даже если он не выбран победителем текущего матча.
                      if (slotStatus === 'CORRECT') {
                          // Если я его выбрал и дальше - отлично, но статус "правильности попадания сюда" все равно зеленый.
                          // Примечание: isUserPick поменяет стиль (добавит галочку или синюю рамку), но цвет текста диктуется 'correct'.
                          // Если нужно отличать "Правильно пришел + Выбран дальше" от "Правильно пришел + Не выбран",
                          // то это делается через пропс showCheck или p1Status='selected' (синий).
                          
                          // Но по твоему запросу: "Зайдель (выбрана ранее) должна быть зеленой".
                          return 'correct'; 
                      }

                      // B. Игрок стоит НЕПРАВИЛЬНО (в реальности там другой)
                      if (slotStatus === 'INCORRECT') {
                          return 'incorrect'; // Красный (зачеркнутый)
                      }
                      
                      // C. Игрок просто выбран пользователем (но статус пока неизвестен/pending)
                      if (isUserPick) return 'selected';

                      return 'default';
                  };

                  const myPick = match.predicted_winner;
                  const p1IsPick = clean(myPick) === clean(uP1.name);
                  const p2IsPick = clean(myPick) === clean(uP2.name);
                  
                  const p1Stat = getStatus(uP1.name, match.player1_status, p1IsPick);
                  const p2Stat = getStatus(uP2.name, match.player2_status, p2IsPick);

                  const getHint = (status: string, realName?: string) => {
                      if (status === 'incorrect' && realName && clean(realName) !== 'tbd' && clean(realName) !== 'bye') {
                          return realName;
                      }
                      return null;
                  };

                  if (selectedRound === 'Champion') {
                      return (
                          <div key={match.id} className="w-full">
                              <BracketMatchCard 
                                  player1={uP1} 
                                  player2={null} 
                                  p1Status={p1Stat as any} 
                                  p1Hint={getHint(p1Stat, match.real_player1)} 
                                  isChampion={true} 
                                  showChecks={false}
                              />
                          </div>
                      );
                  }

                  return (
                    <div key={match.id} className="w-full">
                      <BracketMatchCard 
                          player1={uP1} 
                          player2={uP2} 
                          scores={scores} 
                          
                          p1Status={p1Stat as any} 
                          p2Status={p2Stat as any} 
                          
                          p1Hint={getHint(p1Stat, match.real_player1)} 
                          p2Hint={getHint(p2Stat, match.real_player2)}
                          
                          // Показываем галочку (синюю), только если это текущий выбор юзера
                          // Но сам текст будет зеленым благодаря статусу 'correct'
                          showChecks={false} 
                          showConnector={selectedRound !== 'F'}
                      />
                    </div>
                  );
                })
              ) : <div className="flex h-full items-center justify-center py-20"><p className="text-[#5F6067] text-sm">Нет матчей</p></div>}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}