import type { Metadata } from 'next';
import LoginScreen from '@/components/landing/LoginScreen';
import JsonLd from '@/components/JsonLd';
import { appJsonLd, faqJsonLd, FAQ_EN, DESCRIPTION_EN, KEYWORDS_EN } from '@/lib/seo';

export const metadata: Metadata = {
  title: { absolute: 'Tennis Challenge: free tennis predictions and ATP & WTA bracket game' },
  description: DESCRIPTION_EN,
  keywords: KEYWORDS_EN,
  alternates: { canonical: '/en', languages: { ru: '/login', en: '/en', 'x-default': '/login' } },
  openGraph: {
    locale: 'en_US', alternateLocale: ['ru_RU'], siteName: 'Tennis Challenge',
    title: 'Tennis Challenge: predict ATP and WTA brackets', description: DESCRIPTION_EN,
    images: [{ url: '/og-2.jpg', width: 1200, height: 630, alt: 'Tennis Challenge' }],
  },
};

export default function EnglishLanding() {
  return (
    <div lang="en">
      <JsonLd data={appJsonLd('en')} />
      <JsonLd data={faqJsonLd(FAQ_EN)} />
      <LoginScreen lang="en" />
    </div>
  );
}
