import type { Metadata } from 'next';
import JsonLd from '@/components/JsonLd';
import { fetchTournaments, SITE_URL } from '@/lib/seo';

// Заголовок и описание страницы турнира для поисковиков и превью ссылок (страница сама грузится в браузере)
async function find(id: string) {
  return (await fetchTournaments()).find((t) => String(t.id) === id) || null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const t = await find(id);
  if (!t) return { title: 'Турнир' };
  const when = t.dates ? ` (${t.dates})` : '';
  const title = `${t.name}: прогноз на сетку турнира${t.type ? ` ${t.type}` : ''}`;
  const description = `Заполни сетку ${t.name}${when} и угадай чемпиона. Бесплатная игра-прогноз по теннису: очки за каждый угаданный матч и рейтинг игроков.`;
  const images = t.image_url ? [{ url: t.image_url }] : [{ url: '/og-2.jpg', width: 1200, height: 630 }];
  return {
    title: { absolute: `${title} · Теннисный челлендж` },
    description,
    alternates: { canonical: `/tournament/${id}` },
    openGraph: { title, description, images, type: 'website', locale: 'ru_RU' },
  };
}

export default async function TournamentLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await find(id);
  return (
    <>
      {t && (
        <JsonLd data={{
          '@context': 'https://schema.org', '@type': 'SportsEvent', name: t.name, sport: 'Tennis',
          url: `${SITE_URL}/tournament/${id}`, description: t.description || undefined,
          image: t.image_url || `${SITE_URL}/og-2.jpg`, eventStatus: 'https://schema.org/EventScheduled',
        }} />
      )}
      {children}
    </>
  );
}
