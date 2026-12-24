'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useApi } from '@/hooks/useApi';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { POLL_CLOSES_AT, PollStatus, SEASON } from '@/lib/predictions';
import { TEXTS } from '@/lib/predictionsText';
import { usePredictionsLang } from '@/hooks/usePredictionsLang';
import { SectionHead } from './shared';
import { useNow } from './BracketHero';
import { YearEcho } from '@/components/predictions/YearEcho';

// Опрос «Предсказания на сезон» на месте «Матчей дня». С первым матчем сезона блок сам уступает место fallback.
export function PredictionsBlock({ fallback }: { fallback: React.ReactNode }) {
  const now = useNow();
  // Время сервера и браузера может разойтись, поэтому решаем после гидратации
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const lang = usePredictionsLang();
  const t = TEXTS[lang];
  const { impact } = useHapticFeedback();
  const early = now < POLL_CLOSES_AT;
  const { data, error } = useApi<PollStatus>(ready && early ? '/api/predictions/status' : null);

  if (ready && (!early || error || data?.is_open === false)) return <>{fallback}</>;

  return (
    <section lang={lang}>
      <SectionHead title={t.section} />
      {!data ? <div className="h-[200px] animate-pulse rounded-[20px] bg-pc-surface lg:h-[296px] lg:rounded-[24px]" /> : (
        <Link href="/predictions" onClick={() => impact('medium')}
          className="login-press relative flex h-[200px] flex-col justify-between overflow-hidden rounded-[20px] bg-pc-lime p-5 text-pc-on-accent outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base lg:h-[296px] lg:rounded-[24px] lg:p-6">
          <YearEcho year={SEASON} colors={['#7C3AED', '#1677FF', '#F2F5FA', '#0B0E14']} step={5}
            className="absolute right-3 top-4 text-[84px] max-[374px]:hidden lg:left-6 lg:right-auto lg:top-[92px] lg:text-[128px]" />
          <span className="relative max-w-[150px] text-balance text-[24px] font-extrabold leading-[28px] tracking-[-0.02em] lg:max-w-none lg:text-[28px] lg:leading-[32px]">
            {data.done ? (data.left > 0 ? t.more(data.left) : t.ready) : t.guess}
          </span>
          <span className="relative flex items-end justify-between gap-3">
            <span className="text-[14px] font-semibold leading-[20px]">
              {data.done && !data.left ? t.editable : t.opened}<br />
              <span className="tabular-nums">{t.left(POLL_CLOSES_AT - now)}</span>
            </span>
            <span className="flex h-12 shrink-0 items-center rounded-full bg-pc-base px-6 text-[17px] font-bold leading-[22px] text-pc-text">
              {data.done && !data.left ? t.share : t.answer}
            </span>
          </span>
        </Link>
      )}
    </section>
  );
}
