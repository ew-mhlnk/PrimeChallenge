import type { Metadata } from 'next';
import JsonLd from '@/components/JsonLd';
import { appJsonLd, faqJsonLd, FAQ_RU } from '@/lib/seo';

export const metadata: Metadata = {
  title: { absolute: 'Теннисный челлендж: прогнозы на теннис, сетки турниров ATP и WTA бесплатно' },
  alternates: { canonical: '/login', languages: { ru: '/login', en: '/en', 'x-default': '/login' } },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <JsonLd data={appJsonLd('ru')} />
      <JsonLd data={faqJsonLd(FAQ_RU)} />
      {children}
    </>
  );
}
