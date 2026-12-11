import type { MetadataRoute } from 'next';
import { fetchTournaments, SITE_URL } from '@/lib/seo';

// Собираем при запросе (турниры берём из API с кэшем на час), а не на сборке, когда API может быть недоступен
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const langs = { languages: { ru: `${SITE_URL}/login`, en: `${SITE_URL}/en` } };
  const pages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE_URL}/login`, lastModified: now, changeFrequency: 'weekly', priority: 0.8, alternates: langs },
    { url: `${SITE_URL}/en`, lastModified: now, changeFrequency: 'weekly', priority: 0.8, alternates: langs },
    { url: `${SITE_URL}/daily`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${SITE_URL}/archive`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/leaderboard`, lastModified: now, changeFrequency: 'daily', priority: 0.7 },
    { url: `${SITE_URL}/rules`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
  ];
  const ts = await fetchTournaments();
  const visible = ts.filter((t) => ['ACTIVE', 'CLOSED', 'COMPLETED', 'PLANNED'].includes(String(t.status || '').toUpperCase()));
  return [
    ...pages,
    ...visible.map((t) => ({
      url: `${SITE_URL}/tournament/${t.id}`, lastModified: now,
      changeFrequency: (String(t.status).toUpperCase() === 'ACTIVE' ? 'daily' : 'monthly') as 'daily' | 'monthly',
      priority: String(t.status).toUpperCase() === 'ACTIVE' ? 0.9 : 0.5,
    })),
  ];
}
