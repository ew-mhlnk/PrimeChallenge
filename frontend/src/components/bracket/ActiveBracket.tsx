'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import toast from 'react-hot-toast';
import { BracketMatch, Tournament } from '@/types';
import { bracketProgress, roundProgress, useActiveTournament } from '@/hooks/useActiveTournament';
import { requireLogin } from '@/lib/loginPrompt';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BracketMatchCard, RowStatus } from './BracketMatchCard';
import RoundsTrack, { NOTE_CARD_H } from './RoundsTrack';
import BracketHeader from './BracketHeader';
import RoundTabs from './RoundTabs';
import { useH2HSheet } from '../h2h/H2H';
import { useDrawH2H } from '@/hooks/useH2H';
import ChampionCard from './ChampionCard';
import Hint from '../onboarding/Hint';
import { useOnboarding } from '@/hooks/useOnboarding';
import { BTN_CHIP, EASE_OUT, PRESS } from '../home/shared';
import { accentOf, roundLabel } from './theme';
import { tr } from '@/lib/lang';
import { useT } from '@/hooks/useT';
import { closeNote, matchClosed } from '@/lib/teamEvent';

// Заполнение сетки, макеты 03a (WTA, фиолетовый) и 03b (ATP, синий).
// Телефон: шапка, вкладки раундов, матчи, «Сохранить» внизу поверх.
// Компьютер: общая сетка 12 колонок, шапка и вкладки слева на 4, матчи справа на 8.

const Check = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="shrink-0" aria-hidden><path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

// Сетка сохраняется и сама, а кнопка даёт сохранить сразу и увидеть подтверждение
type Press = 'idle' | 'loading' | 'success';

// Счётчик: при новом выборе цифра перекатывается вверх, при сбросе выбора вниз
const Counter = ({ picked, total }: { picked: number; total: number }) => {
  const [seen, setSeen] = useState({ picked, up: true });
  if (seen.picked !== picked) setSeen({ picked, up: picked > seen.picked });
  const y = seen.up ? 8 : -8;
  return (
    <span className="inline-flex text-[13px] font-semibold tabular-nums opacity-70">
      <AnimatePresence mode="popLayout" initial={false} custom={y}>
        <motion.span key={picked} custom={y} variants={ROLL} initial="from" animate="on" exit="to" transition={{ duration: 0.18, ease: EASE_OUT }}>{picked}</motion.span>
      </AnimatePresence>
      /{total}
    </span>
  );
};
const ROLL = {
  from: (y: number) => ({ y, opacity: 0 }),
  on: { y: 0, opacity: 1 },
  to: (y: number) => ({ y: -y, opacity: 0 }),
};

// Кнопка и есть шкала: лайм заливает её слева направо по мере заполнения сетки. Два одинаковых слоя друг на друге:
// тёмный снизу и лаймовый сверху, у верхнего открыта только заполненная часть, поэтому текст меняет цвет ровно на границе.
const SaveButton = ({ press, failed, picked, total, onClick }: {
  press: Press; failed: boolean; picked: number; total: number; onClick: () => void;
}) => {
  const t = useT();
  const saved = t('Сохранено', 'Saved');
  const retry = t('Не сохранено. Повторить', 'Not saved. Retry');
  const label = press === 'loading' ? t('Сохраняем', 'Saving') : press === 'success' ? saved : failed ? retry : t(`Сохранить, выбрано ${picked} из ${total}`, `Save, ${picked} of ${total} picked`);
  const content = press === 'loading' ? (
    <span className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
  ) : press === 'success' ? (
    <><Check />{saved}</>
  ) : failed ? retry : (
    <span className="flex items-baseline gap-2">{t('Сохранить', 'Save')}{total > 0 && <Counter picked={picked} total={total} />}</span>
  );
  const layer = 'flex h-full items-center justify-center gap-2 px-6';
  const left = total > 0 ? 100 - (picked / total) * 100 : 0;
  return (
    <MotionConfig reducedMotion="user">
      <motion.button type="button" whileTap={press === 'idle' ? PRESS : undefined} onClick={onClick} disabled={press !== 'idle'} aria-label={label}
        className={`pointer-events-auto relative h-12 min-w-[200px] overflow-hidden rounded-full text-[17px] font-bold leading-[22px] ${BTN_CHIP}`}>
        <span aria-hidden className={layer}>{content}</span>
        <span aria-hidden className={`absolute inset-0 bg-pc-lime text-pc-on-accent transition-[clip-path] duration-[400ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${layer}`}
          style={{ clipPath: `inset(0 ${left}% 0 0)` }}>{content}</span>
        {/* Контур поверх слоёв: и почти пустая кнопка остаётся главной на экране */}
        <span aria-hidden className="absolute inset-0 rounded-full shadow-[inset_0_0_0_2px_#B8F227]" />
      </motion.button>
      <span role="status" className="sr-only">{press === 'success' ? saved : ''}</span>
    </MotionConfig>
  );
};

const CONFIRM_MS = 1500;  // сколько кнопка показывает «Сохранено»
const ADVANCE_MS = 450;  // успеть увидеть свой выбор, прежде чем откроется следующий раунд

const clean = (name: string | undefined | null) => (!name || name === 'TBD' || name.toLowerCase() === 'bye' ? 'tbd' : name);

export default function ActiveBracket({ tournament }: { tournament: Tournament }) {
  const t = useT();
  const { bracket, selectedRound, setSelectedRound, rounds, handlePick, saveNow, saveStatus } = useActiveTournament(tournament);
  const { impact, notification, selection } = useHapticFeedback();
  const [celebrate, setCelebrate] = useState(false);
  const { show: hinting, close: closeHint } = useOnboarding('bracket');
  const closeCard = useCallback(() => setCelebrate(false), []);
  const accent = accentOf(tournament);
  const metOf = useDrawH2H(tournament.id);
  const h2hSheet = useH2HSheet();

  const next = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [press, setPress] = useState<Press>('idle');
  const confirm = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(next.current); clearTimeout(confirm.current); }, []);

  // United Cup: матч закрывается в своё время, перерисовываем экран ровно тогда
  const [, tick] = useState(0);
  const nextClose = Math.min(...Object.values(bracket).flat().filter((m) => m.closes_at && !matchClosed(m)).map((m) => new Date(m.closes_at!).getTime()));
  useEffect(() => {
    if (!Number.isFinite(nextClose)) return;
    const id = setTimeout(() => tick((n) => n + 1), Math.min(nextClose - Date.now() + 50, 86_400_000));
    return () => clearTimeout(id);
  });

  if (!selectedRound) return null;

  const total = bracketProgress(bracket, rounds);
  const inRound = roundProgress(bracket, selectedRound);
  const champion = bracket['Champion']?.[0]?.predicted_winner;
  // Доля заполненных матчей каждого раунда, от 0 до 1. Чемпион известен, как только выбран победитель финала
  const filled: Record<string, number> = {};
  rounds.forEach((r) => {
    const p = roundProgress(bracket, r);
    filled[r] = r === 'Champion' ? Number(!!champion) : p.total > 0 ? p.picked / p.total : 0;
  });

  // Новичку: сначала как выбирать, после первого выбора — что дальше. Открыл другой раунд, значит, разобрался
  const hint = hinting && total.picked < total.total && (
    <Hint key={total.picked ? 'next' : 'pick'} onClose={closeHint}
      text={total.picked
        ? t('Победитель прошёл дальше. Выбор можно менять до закрытия.', 'The winner moved on. You can change your picks until the bracket closes.')
        : t('Нажми на того, кто победит. Он пройдёт в следующий раунд.', 'Tap the player you think will win. They go through to the next round.')} />
  );

  const changeRound = (to: string) => {
    clearTimeout(next.current);
    if (to === selectedRound || !rounds.includes(to)) return;
    selection();
    setSelectedRound(to);
    if (hinting && total.picked) closeHint();
  };

  const pick = (round: string, matchId: string, player: string) => {
    if (player === 'TBD' || player === 'Bye') return;
    impact('light');
    const after = handlePick(round, matchId, player);
    if (!after) return;
    clearTimeout(next.current);

    const all = bracketProgress(after, rounds);
    const champChanged = after['Champion']?.[0]?.predicted_winner !== champion;
    if (all.picked >= all.total && (total.picked < total.total || champChanged)) {
      notification('success');
      next.current = setTimeout(() => setCelebrate(true), ADVANCE_MS);
      return;
    }
    // Раунд только что заполнен: открываем ближайший, где ещё есть что выбрать
    const now = roundProgress(after, round);
    if (filled[round] >= 1 || now.picked < now.total) return;
    const i = rounds.indexOf(round);
    const to = [...rounds.slice(i + 1), ...rounds.slice(0, i)].find((r) => {
      const p = roundProgress(after, r);
      return p.picked < p.total;
    });
    if (to) next.current = setTimeout(() => { selection(); setSelectedRound(to); }, ADVANCE_MS);
  };

  const save = async () => {
    if (!requireLogin(tr('Чтобы заполнить сетку и получать очки, нужен аккаунт.', 'You need an account to fill in brackets and earn points.'))) return;
    if (total.picked === 0) { toast(t('Сначала выбери победителя хотя бы в одном матче', 'Pick the winner of at least one match first'), { id: 'bracket-empty' }); return; }
    impact('medium');
    setPress('loading');
    if (!(await saveNow())) { notification('error'); setPress('idle'); return; }
    notification('success');
    setPress('success');
    confirm.current = setTimeout(() => setPress('idle'), CONFIRM_MS);
  };

  const saveButton = <SaveButton press={press} failed={saveStatus === 'error'} picked={total.picked} total={total.total} onClick={save} />;
  const renderCard = (round: string, m: BracketMatch) => {
    const myPick = m.predicted_winner;
    const closed = matchClosed(m);
    const won = closed ? clean(m.actual_winner) : 'tbd';
    const hint = (name?: string) => (status(name) === 'incorrect' ? m.actual_winner : null);
    const status = (name: string | null | undefined): RowStatus => {
      if (!name || name === 'TBD') return 'tbd';
      if (clean(myPick) !== clean(name)) return 'default';
      if (!closed || !m.actual_winner) return 'selected';
      return clean(m.actual_winner) === clean(name) ? 'correct' : 'incorrect';
    };
    if (round === 'Champion') {
      return <BracketMatchCard isChampion accent={accent} player1={m.player1} p1Status={status(m.player1?.name)} />;
    }
    const met = metOf(m.player1?.name, m.player2?.name);
    return (
      <BracketMatchCard
        accent={accent}
        h2h={met && { wins: met.wins, onOpen: () => h2hSheet.open(met, m.player1.name, m.player2.name) }}
        player1={m.player1}
        player2={m.player2}
        scores={m.scores || []}
        p1Status={status(m.player1?.name)}
        p2Status={status(m.player2?.name)}
        p1Hint={hint(m.player1?.name)}
        p2Hint={hint(m.player2?.name)}
        loser={won === 'tbd' ? null : won === clean(m.player1?.name) ? 2 : 1}
        note={accent.team ? closeNote(m) ?? t('Время матча скоро появится', 'Match time to be announced') : null}
        onP1Click={closed ? undefined : () => pick(round, m.id, m.player1.name)}
        onP2Click={closed ? undefined : () => pick(round, m.id, m.player2.name)}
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
              <RoundTabs rounds={rounds} selected={selectedRound} onSelect={changeRound} accent={accent} filled={filled} />
            </div>
            <div className="hidden lg:block">
              {saveButton}
            </div>
            {hint && <div className="mt-4 hidden lg:block">{hint}</div>}
          </div>
        </aside>

        <main className="px-4 pb-[112px] pt-4 lg:col-span-8 lg:px-0 lg:pb-0 lg:pt-0">
          {/* Компьютер: заголовок раунда на одной линии с верхом обложки */}
          <div className="mb-4 hidden h-[34px] items-baseline justify-between lg:flex">
            <h2 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{roundLabel(selectedRound)}</h2>
            {inRound.total > 0 && (
              <span className="text-[15px] font-medium leading-[20px] tabular-nums text-pc-muted">{t(`Выбрано ${inRound.picked} из ${inRound.total}`, `${inRound.picked} of ${inRound.total} picked`)}</span>
            )}
          </div>

          <RoundsTrack
            cardH={accent.team ? NOTE_CARD_H : undefined}
            rounds={rounds}
            active={selectedRound}
            matchesOf={(r) => bracket[r] || []}
            keyOf={(m) => m.id}
            renderCard={renderCard}
            connect={(r) => !['F', 'Champion'].includes(r)}
            onSwipe={(dir) => { const i = rounds.indexOf(selectedRound) + dir; if (i >= 0 && i < rounds.length) changeRound(rounds[i]); }}
            empty={<p className="py-20 text-center text-[15px] text-pc-muted">{t('В этом раунде пока нет матчей', 'No matches in this round yet')}</p>}
          />
        </main>
      </div>

      {/* Телефон: кнопка поверх списка, под ней затемнение, чтобы карточки не спорили с ней */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center bg-gradient-to-t from-pc-base via-pc-base/80 to-transparent pb-[calc(16px+env(safe-area-inset-bottom))] pt-10 lg:hidden">
        {saveButton}
      </div>

      {/* Телефон: подсказка над кнопкой (кнопка 48, под ней 16, между ними 12) */}
      {hint && <div className="fixed inset-x-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-[440px] lg:hidden">{hint}</div>}

      {champion && (
        <ChampionCard open={celebrate} onClose={closeCard} champion={champion} tournament={tournament} accent={accent}
          status={saveStatus} total={total.total} />
      )}
      {h2hSheet.sheet}
    </div>
  );
}
