'use client';

import { useRouter } from 'next/navigation';
import Screen from '@/components/Screen';
import { BTN_CHIP, SURFACE } from '@/components/home/shared';
import { restartOnboarding } from '@/lib/onboarding';

// Очки за угаданный матч: раунд → ТБШ, 1000, 500, 250 (как в настройках подсчёта)
const ROWS: [string, ...(number | null)[]][] = [
  ['R128', 1, 1, null, null],
  ['R64', 2, 1, 1, 1],
  ['R32', 4, 2, 1, 1],
  ['R16', 8, 4, 2, 2],
  ['QF', 12, 8, 4, 3],
  ['SF', 16, 12, 8, 4],
  ['Final', 20, 16, 12, 6],
];

const H2 = 'text-[20px] font-bold leading-[26px] tracking-[-0.01em]';
const P = 'mt-2 text-pretty text-[16px] leading-[24px] text-pc-muted';

export default function RulesPage() {
  const router = useRouter();
  return (
    <Screen back narrow title="Правила">
      <div className="flex flex-col gap-8">
        <section>
          <h2 className={H2}>Об игре</h2>
          <p className={P}>
            Tennis Challenge — фэнтези-игра по теннису. Твоя задача: предсказать победителей всех матчей в турнирной сетке до начала турнира.
          </p>
        </section>

        <section>
          <h2 className={H2}>Сетки турниров</h2>
          <p className={P}>Очки начисляются за каждый угаданный исход. Чем дальше раунд и крупнее турнир, тем их больше.</p>
          <div className={`${SURFACE} mt-4 overflow-hidden rounded-[24px]`}>
            <table className="w-full table-fixed text-center text-[16px] leading-[22px]">
              <thead>
                <tr className="text-[13px] leading-[18px] text-pc-muted">
                  <th scope="col" className="w-[26%] py-3 pl-5 text-left font-medium">Раунд</th>
                  {['ТБШ', '1000', '500', '250'].map((c) => <th key={c} scope="col" className="py-3 font-medium last:pr-3">{c}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-pc-stroke border-t border-pc-stroke">
                {ROWS.map(([round, ...points]) => (
                  <tr key={round}>
                    <th scope="row" className="py-3 pl-5 text-left font-semibold">{round}</th>
                    {points.map((v, i) => (
                      <td key={i} className={`py-3 tabular-nums last:pr-3 ${i === 0 ? 'font-bold text-pc-lime' : v === null ? 'text-pc-muted/50' : 'font-medium'}`}>{v ?? '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2 className={H2}>Дейли</h2>
          <p className={P}>
            Каждый игровой день выбирай победителей отдельных матчей. <span className="font-semibold text-pc-text">Один верный прогноз — один балл</span> в рейтинг Дейли.
          </p>
        </section>

        <button type="button" onClick={() => { restartOnboarding(); router.push('/'); }}
          className={`login-press flex h-12 items-center justify-center self-start rounded-full px-7 text-[17px] font-bold leading-[22px] ${BTN_CHIP}`}>
          Показать, как играть
        </button>
      </div>
    </Screen>
  );
}
