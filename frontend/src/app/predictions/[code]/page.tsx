import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Screen from '@/components/Screen';
import { primaryBtn } from '@/components/rooms/Sheet';
import { fetchCard } from '@/lib/predictionCard';
import { imagePath, pollIsOpen } from '@/lib/predictions';

// Карточка с чужими предиктами: сюда ведёт ссылка, которой делятся. В превью ссылки горизонтальный баннер.

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const card = await fetchCard(code).catch(() => null);
  if (!card) return { robots: { index: false } };
  const title = card.name ? `${card.name}: предикты на ${card.season} год` : `Предикты на ${card.season} год`;
  const description = 'Сделай свои предикты в Теннисном челлендже, а в конце года сверим, кто угадал.';
  const images = [{ url: imagePath(code, 'link', card.version), width: 1200, height: 630, alt: title }];
  return {
    title: { absolute: `${title} · Теннисный челлендж` },
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function PredictionCardPage({ params }: Props) {
  const { code } = await params;
  const card = await fetchCard(code);
  if (!card) notFound();
  const open = pollIsOpen();
  return (
    <Screen title={`Предикты на ${card.season}`} subtitle={card.name || undefined} back="/" narrow>
      <div className="mx-auto flex max-w-[400px] flex-col gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imagePath(code, 'story', card.version)} width={1080} height={1920}
          alt={[...card.rows.map((r) => `${r.title}: ${r.m.name}, ${r.w.name}`), ...card.extras.map((e) => `${e.title}: ${e.values.join(', ')}`)].join('. ')}
          className="h-auto w-full rounded-[24px] bg-pc-surface shadow-[0_0_0_1px_rgba(190,215,255,0.12)]" />
        <div className="sticky bottom-[max(16px,env(safe-area-inset-bottom))]">
          <Link href={open ? '/predictions' : '/'} className={primaryBtn}>
            {open ? 'Сделать свои предикты' : 'Играть в Теннисный челлендж'}
          </Link>
        </div>
      </div>
    </Screen>
  );
}
