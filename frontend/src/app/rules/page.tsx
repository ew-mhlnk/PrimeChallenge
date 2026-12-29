'use client';

import { useRouter } from 'next/navigation';
import Screen from '@/components/Screen';
import { BTN_CHIP, SURFACE } from '@/components/home/shared';
import { restartOnboarding } from '@/lib/onboarding';
import { useT } from '@/hooks/useT';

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
  const t = useT();
  const router = useRouter();
  return (
    <Screen back narrow title={t('Правила', 'Rules')}>
      <div className="flex flex-col gap-8">
        <section>
          <h2 className={H2}>{t('Об игре', 'About the game')}</h2>
          <p className={P}>
            {t('Tennis Challenge — фэнтези-игра по теннису. Твоя задача: предсказать победителей всех матчей в турнирной сетке до начала турнира.',
              'Tennis Challenge is a fantasy tennis game. Your goal is to predict the winner of every match in the draw before the tournament starts.')}
          </p>
        </section>

        <section>
          <h2 className={H2}>{t('Сетки турниров', 'Tournament brackets')}</h2>
          <p className={P}>{t('Очки начисляются за каждый угаданный исход. Чем дальше раунд и крупнее турнир, тем их больше.', 'You earn points for every match you get right. The later the round and the bigger the tournament, the more points you get.')}</p>
          <div className={`${SURFACE} mt-4 overflow-hidden rounded-[24px]`}>
            <table className="w-full table-fixed text-center text-[16px] leading-[22px]">
              <thead>
                <tr className="text-[13px] leading-[18px] text-pc-muted">
                  <th scope="col" className="w-[26%] py-3 pl-5 text-left font-medium">{t('Раунд', 'Round')}</th>
                  {[t('ТБШ', 'SLAM'), '1000', '500', '250'].map((c) => <th key={c} scope="col" className="py-3 font-medium last:pr-3">{c}</th>)}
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
          <p className={P}>
            <span className="font-semibold text-pc-text">United Cup.</span>{' '}
            {t('Угадываем страны в плей-офф, очки как у турниров 500. Пары известны не сразу, поэтому каждый четвертьфинал закрывается с началом матча. Если твоя страна вылетела, в открытых раундах можно выбрать другую.',
              'Pick countries in the knockout stage, with the same points as 500 events. The pairs aren’t all known at once, so each quarter-final closes when it starts. If your country is out, you can pick another one in the rounds that are still open.')}
          </p>
        </section>

        <section>
          <h2 className={H2}>{t('Дейли', 'Daily')}</h2>
          <p className={P}>
            {t('Каждый игровой день выбирай победителей отдельных матчей.', 'Every match day, pick the winners of selected matches.')} <span className="font-semibold text-pc-text">{t('Один верный прогноз — один балл', 'One correct pick is one point')}</span> {t('в рейтинг Дейли.', 'in the Daily rankings.')}
          </p>
        </section>

        <button type="button" onClick={() => { restartOnboarding(); router.push('/'); }}
          className={`login-press flex h-12 items-center justify-center self-start rounded-full px-7 text-[17px] font-bold leading-[22px] ${BTN_CHIP}`}>
          {t('Показать, как играть', 'Show me how to play')}
        </button>
      </div>
    </Screen>
  );
}
