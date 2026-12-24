import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Screen from '@/components/Screen';
import { primaryBtn } from '@/components/rooms/Sheet';
import { fetchCard } from '@/lib/predictionCard';
import { imagePath, pollIsOpen } from '@/lib/predictions';
import { toLang } from '@/lib/lang';
import { TEXTS } from '@/lib/predictionsText';

// Карточка с чужими предсказаниями: сюда ведёт ссылка, которой делятся. В превью ссылки горизонтальный баннер.
// Язык (?lang=en) — язык того, кто поделился.

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { code } = await params;
  const lang = toLang((await searchParams).lang);
  const t = TEXTS[lang];
  const card = await fetchCard(code, lang).catch(() => null);
  if (!card) return { robots: { index: false } };
  const title = t.cardTitle(card.name, card.season);
  const description = t.cardText;
  const images = [{ url: imagePath(code, 'link', card.version, lang), width: 1200, height: 630, alt: title }];
  return {
    title: { absolute: `${title} · ${t.app}` },
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, images, siteName: t.app, locale: lang === 'en' ? 'en_US' : 'ru_RU' },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function PredictionCardPage({ params, searchParams }: Props) {
  const { code } = await params;
  const lang = toLang((await searchParams).lang);
  const t = TEXTS[lang];
  const card = await fetchCard(code, lang);
  if (!card) notFound();
  const open = pollIsOpen();
  return (
    <Screen lang={lang} title={t.title(card.season)} backLabel={t.back} subtitle={card.name || undefined} back="/" narrow>
      <div className="mx-auto flex max-w-[400px] flex-col gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imagePath(code, 'story', card.version, lang)} width={1080} height={1920}
          alt={[...card.rows.map((r) => `${r.title}: ${r.m.name}, ${r.w.name}`), ...card.extras.map((e) => `${e.title}: ${e.values.join(', ')}`)].join('. ')}
          className="h-auto w-full rounded-[24px] bg-pc-surface shadow-[0_0_0_1px_rgba(190,215,255,0.12)]" />
        <div className="sticky bottom-[max(16px,env(safe-area-inset-bottom))]">
          <Link href={open ? '/predictions' : '/'} className={primaryBtn}>
            {open ? t.makeYours : t.play}
          </Link>
        </div>
      </div>
    </Screen>
  );
}
