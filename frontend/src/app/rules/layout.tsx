import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Правила и очки: как считаются прогнозы на теннис',
  description: 'Сколько очков дают за угаданный раунд на турнирах Большого шлема, Мастерсах 1000, турнирах 500 и 250. Правила игры Теннисный челлендж.',
  alternates: { canonical: '/rules' },
};

export default function RulesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
