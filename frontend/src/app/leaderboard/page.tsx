'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import Screen from '@/components/Screen';
import { CARD_LINK, PRESS, SURFACE } from '@/components/home/shared';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';

// Раздел «Лидеры»: три рейтинга. Телефон — карточки друг под другом, компьютер — три в ряд.
const CARDS = [
  { href: '/leaderboard/tournaments', title: 'Турниры', text: 'Кто точнее заполнил сетку' },
  { href: '/leaderboard/daily', title: 'Дейли', text: 'Кто чаще угадывает матчи дня' },
  { href: '/leaderboard/rooms', title: 'Комнаты', text: 'Чья компания сильнее по сумме очков' },
];

export default function LeaderboardHub() {
  const { impact } = useHapticFeedback();
  return (
    <Screen title="Лидеры">
      <div className="grid gap-3 lg:grid-cols-3 lg:gap-6">
        {CARDS.map((c) => (
          <motion.div key={c.href} whileTap={PRESS}>
            <Link href={c.href} onClick={() => impact('light')}
              className={`${SURFACE} ${CARD_LINK} flex h-full items-center gap-4 rounded-[24px] p-5 lg:p-6`}>
              <div className="min-w-0 flex-1">
                <h2 className="text-[20px] font-bold leading-[26px] tracking-[-0.01em]">{c.title}</h2>
                <p className="mt-1 text-pretty text-[15px] leading-[20px] text-pc-muted">{c.text}</p>
              </div>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-pc-muted opacity-70" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
            </Link>
          </motion.div>
        ))}
      </div>
    </Screen>
  );
}
