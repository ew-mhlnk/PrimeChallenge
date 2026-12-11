import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const langs = { languages: { ru: `${SITE_URL}/login`, en: `${SITE_URL}/en` } };
  return [
    { url: `${SITE_URL}/login`, lastModified: now, changeFrequency: 'weekly', priority: 1, alternates: langs },
    { url: `${SITE_URL}/en`, lastModified: now, changeFrequency: 'weekly', priority: 0.9, alternates: langs },
    { url: `${SITE_URL}/rules`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
  ];
}
