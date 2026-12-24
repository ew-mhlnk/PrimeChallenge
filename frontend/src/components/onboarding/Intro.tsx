'use client';

import { useState } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import { motion, MotionConfig } from 'framer-motion';
import { DailyMatch, Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { useOnboarding } from '@/hooks/useOnboarding';
import { BracketMatchCard } from '@/components/bracket/BracketMatchCard';
import { accentOf } from '@/components/bracket/theme';
import { DailyMatchCard } from '@/components/daily/DailyMatchCard';
import { Avatar } from '@/components/leaderboard/Avatar';
import { primaryBtn } from '@/components/rooms/Sheet';
import { EASE_OUT, TEXT_LINK } from '@/components/home/shared';
import type { Pair } from '@/lib/lang';
import { useT } from '@/hooks/useT';

// Знакомство при первом входе: три шага, на первых двух можно попробовать выбор на настоящих карточках.
// Снизу на телефоне, по центру на компьютере. Высота примера одна на все шаги, чтобы кнопка не прыгала.

const NOTE = 'text-center text-[13px] font-medium leading-[18px] text-pc-muted';
const ATP = accentOf({ type: 'ATP', tag: 'ATP', name: 'ATP' });

const BracketDemo = () => {
  const t = useT();
  const sinner = t('🇮🇹 Я. Синнер', '🇮🇹 J. Sinner');
  const alcaraz = t('🇪🇸 К. Алькарас', '🇪🇸 C. Alcaraz');
  const [pick, setPick] = useState<string | null>(null);
  const { impact } = useHapticFeedback();
  const choose = (name: string) => { impact('light'); setPick(name); };
  return (
    <div className="flex flex-col gap-2">
      <BracketMatchCard accent={ATP} player1={{ name: sinner }} player2={{ name: alcaraz }}
        p1Status={pick === sinner ? 'selected' : 'default'} p2Status={pick === alcaraz ? 'selected' : 'default'}
        onP1Click={() => choose(sinner)} onP2Click={() => choose(alcaraz)} />
      <p role="status" className={NOTE}>{pick ? t('Вот и твой чемпион', 'And that’s your champion') : t('Попробуй: нажми на игрока', 'Try it: tap a player')}</p>
      <BracketMatchCard isChampion accent={ATP} player1={{ name: pick ?? 'TBD' }} p1Status={pick ? 'default' : 'tbd'} />
    </div>
  );
};

const DailyDemo = () => {
  const t = useT();
  const [pick, setPick] = useState<number | null>(null);
  const { impact } = useHapticFeedback();
  const match = {
    id: 'intro', status: 'PLANNED', tournament: t('WTA Брисбен', 'WTA Brisbane'), start_time: '12:30',
    player1: t('🇵🇱 И. Свёнтек', '🇵🇱 I. Swiatek'), player2: t('🇺🇸 К. Гауфф', '🇺🇸 C. Gauff'), my_pick: pick,
  } as DailyMatch;
  return (
    <div className="flex flex-col gap-3">
      <DailyMatchCard match={match} onPick={(_, w) => { impact('light'); setPick(w); }} />
      <p role="status" className={NOTE}>{pick ? t('Угадаешь, получишь 1 балл', 'Get it right and you earn 1 point') : t('Кто победит? Нажми на игрока', 'Who will win? Tap a player')}</p>
    </div>
  );
};

const FriendsDemo = () => {
  const t = useT();
  const you = t('Ты', 'You');
  return <ol className="overflow-hidden rounded-[24px] bg-pc-base shadow-[inset_0_0_0_1px_rgba(190,215,255,0.08)]" aria-label={t('Пример таблицы комнаты', 'Example of a room table')}>
    {[[t('Маша', 'Emma'), 48], [you, 41], [t('Дима', 'Jack'), 36]].map(([name, points], i) => (
      <li key={name} className={`flex h-16 items-center gap-3 px-4 ${name === you ? 'bg-pc-lime/[0.1]' : ''}`}>
        <span className="w-4 text-center text-[15px] font-semibold leading-[20px] tabular-nums text-pc-muted">{i + 1}</span>
        <Avatar name={String(name)} />
        <span className="min-w-0 flex-1 truncate text-[17px] font-semibold leading-[22px]">{name}</span>
        <span className={`text-[17px] font-bold leading-[22px] tabular-nums ${name === you ? 'text-pc-lime' : ''}`}>{points}</span>
      </li>
    ))}
  </ol>;
};

const STEPS: { title: Pair; text: Pair; Demo: React.ComponentType }[] = [
  { title: ['Заполни сетку турнира', 'Fill in a tournament bracket'],
    text: ['Выбирай, кто победит в каждом матче, до самого чемпиона. Чем дальше раунд и крупнее турнир, тем больше очков.', 'Pick who wins each match, all the way to the champion. Later rounds and bigger tournaments are worth more points.'], Demo: BracketDemo },
  { title: ['Угадывай матчи дня', 'Pick today’s matches'],
    text: ['В разделе «Дейли» отдельные матчи на каждый день. Выбор можно менять, пока матч не начался.', 'Daily has a few matches for every day. You can change your pick until the match starts.'], Demo: DailyDemo },
  { title: ['Играй с друзьями', 'Play with friends'],
    text: ['Создай комнату, отправь ссылку друзьям и следи, кто из вас лучше разбирается в теннисе.', 'Create a room, send your friends the link and see who knows tennis best.'], Demo: FriendsDemo },
];

export default function Intro({ tournaments }: { tournaments: Tournament[] }) {
  const t = useT();
  const { show, close } = useOnboarding('intro');
  const { impact, selection } = useHapticFeedback();
  const [step, setStep] = useState(0);
  if (!show) return null;

  const { title, text, Demo } = STEPS[step];
  const last = step === STEPS.length - 1;
  const open = tournaments.find((x) => x.status === 'ACTIVE');
  const finish = () => { impact('medium'); close(); };

  return (
    <Dialog.Root open onOpenChange={(v) => { if (!v) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-backdrop fixed inset-0 z-[100] bg-pc-base/80" />
        <div className="pointer-events-none fixed inset-0 z-[100] flex items-end justify-center lg:items-center">
          {/* Случайный тап мимо окна не должен отменять знакомство: выход только кнопкой или Esc */}
          <Dialog.Content onInteractOutside={(e) => e.preventDefault()}
            className="sheet-panel pointer-events-auto relative max-h-dvh w-full max-w-[440px] overflow-y-auto rounded-t-[28px] bg-pc-surface px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 font-onest text-pc-text shadow-[0_0_0_1px_rgba(190,215,255,0.12)] outline-none lg:rounded-[28px] lg:px-6 lg:pb-6">
            <MotionConfig reducedMotion="user">
              <div className="flex h-11 items-center justify-between">
                <span className="flex gap-1.5" role="img" aria-label={t(`Шаг ${step + 1} из ${STEPS.length}`, `Step ${step + 1} of ${STEPS.length}`)}>
                  {STEPS.map((s, i) => (
                    <span key={i} className={`h-1 w-6 rounded-full transition-colors duration-200 ${i <= step ? 'bg-pc-lime' : 'bg-pc-chip-hover'}`} />
                  ))}
                </span>
                <button type="button" onClick={close} className={`-mr-3 flex h-11 items-center rounded-full px-3 text-[15px] font-medium leading-[20px] ${TEXT_LINK}`}>
                  {last ? t('Закрыть', 'Close') : t('Пропустить', 'Skip')}
                </button>
              </div>

              <motion.div key={step} initial={step ? { opacity: 0, x: 16 } : false} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22, ease: EASE_OUT }}>
                <div className="mt-2 flex h-[260px] flex-col justify-center"><Demo /></div>
                <Dialog.Title className="mt-5 text-balance text-[24px] font-bold leading-[30px] tracking-[-0.02em]">{t(...title)}</Dialog.Title>
                <Dialog.Description className="mt-2 min-h-[72px] text-pretty text-[16px] leading-[24px] text-pc-muted">{t(...text)}</Dialog.Description>
              </motion.div>

              <div className="mt-5">
                {!last ? (
                  <button type="button" onClick={() => { selection(); setStep(step + 1); }} className={primaryBtn}>{t('Дальше', 'Next')}</button>
                ) : open ? (
                  <Link href={`/tournament/${open.id}`} onClick={finish} className={primaryBtn}>{t('Заполнить первую сетку', 'Fill in my first bracket')}</Link>
                ) : (
                  <button type="button" onClick={finish} className={primaryBtn}>{t('Начать', 'Start')}</button>
                )}
              </div>
            </MotionConfig>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
