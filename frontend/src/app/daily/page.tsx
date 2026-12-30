'use client';

import { MotionConfig } from 'framer-motion';
import { useDailyChallenge } from '@/hooks/useDailyChallenge';
import { isGuest } from '@/lib/loginPrompt';
import { DateSelector } from '@/components/daily/DateSelector';
import { DailyMatchCard } from '@/components/daily/DailyMatchCard';
import { useH2HSheet } from '@/components/h2h/H2H';
import { EmptyState } from '@/components/home/shared';
import Hint from '@/components/onboarding/Hint';
import { useOnboarding } from '@/hooks/useOnboarding';
import { markSeen } from '@/lib/onboarding';
import { useT } from '@/hooks/useT';

// Экран Дейли по макетам «04 Календарь — есть матчи» и «05 Календарь — нет матчей» (Figma: Clean).
// Сверху неделя, под ней 32 и карточки матчей через 12. Телефон: поля 16; планшет и компьютер: колонка 720.

const sameDay = (a: Date, b: Date) =>
  a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();

export default function DailyPage() {
  const t = useT();
  const { matches, isLoading, makePick, selectedDate, setSelectedDate } = useDailyChallenge();

  const h2h = useH2HSheet();
  const hint = useOnboarding('daily');
  // Выбрал сам — подсказка больше не нужна, но сейчас её не убираем: список прыгнул бы под пальцем
  const pick: typeof makePick = (id, w) => { if (!isGuest()) markSeen('daily'); makePick(id, w); };

  const completed = matches.filter((m) => m.status === 'COMPLETED' && Number(m.winner) > 0);
  const guessed = completed.filter((m) => Number(m.my_pick) === Number(m.winner)).length;
  const picked = matches.filter((m) => Number(m.my_pick) > 0).length;
  const isPast = selectedDate < new Date(new Date().setHours(0, 0, 0, 0));
  const isToday = sameDay(selectedDate, new Date());

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-pc-base pb-32 font-onest text-pc-text lg:pb-16">
        <main className="mx-auto w-full max-w-[720px] px-4 pt-[calc(16px+env(safe-area-inset-top))] md:px-6 lg:px-0 lg:pt-10">
          <h1 className="sr-only">{t('Матчи дня', 'Today’s matches')}</h1>
          <div className="mt-8 lg:mt-0">
            <DateSelector selectedDate={selectedDate} onSelect={setSelectedDate} />
          </div>

          <section className="mt-8" aria-live="polite">
            {isLoading ? (
              <div className="flex flex-col gap-3">
                {[0, 1, 2].map((i) => <div key={i} className="h-[140px] animate-pulse rounded-[25px] bg-pc-surface" />)}
              </div>
            ) : matches.length === 0 ? (
              <EmptyState
                text={isPast ? t('В этот день игр не было', 'No matches on this day') : isToday ? t('Игр нет, загляни завтра', 'No matches today, check back tomorrow') : t('Игр пока нет, загляни позже', 'No matches yet, check back later')}
                action={isToday ? undefined : { label: t('К сегодняшним', 'Go to today'), onClick: () => setSelectedDate(new Date()) }}
                bare
              />
            ) : (
              <>
                {hint.show && matches.some((m) => (m.status || 'PLANNED').toUpperCase() === 'PLANNED') && (
                  <Hint className="mb-4" onClose={hint.close}
                    text={t('Нажми на того, кто победит. За верный прогноз 1 балл.', 'Tap the player you think will win. A correct pick earns 1 point.')} />
                )}
                {/* Итог дня: сколько выбрано, а когда матчи сыграны — сколько угадано */}
                <p className="mb-3 flex h-5 items-center justify-between text-[15px] font-medium leading-[20px] text-pc-muted">
                  <span>{t('Матчей', 'Matches')}: <span className="tabular-nums">{matches.length}</span></span>
                  <span className="tabular-nums">
                    {completed.length > 0 ? t(`Угадано ${guessed} из ${completed.length}`, `${guessed} of ${completed.length} correct`) : t(`Выбрано ${picked} из ${matches.length}`, `${picked} of ${matches.length} picked`)}
                  </span>
                </p>
                <div className="flex flex-col gap-3">
                  {matches.map((m) => <DailyMatchCard key={m.id} match={m} onPick={pick}
                    onH2H={(x) => x.h2h && h2h.open(x.h2h, x.player1, x.player2)} />)}
                </div>
              </>
            )}
          </section>
        </main>
        {h2h.sheet}
      </div>
    </MotionConfig>
  );
}
