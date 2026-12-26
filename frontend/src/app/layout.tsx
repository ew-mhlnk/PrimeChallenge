import type { Metadata } from "next";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/onest/wght.css";
import "./globals.css";
import { SITE_URL, DESCRIPTION_RU, KEYWORDS_RU, KEYWORDS_EN } from "@/lib/seo";
import Navigation from '@/components/Navigation';
import { Toaster } from 'react-hot-toast';
import DataProvider from '@/components/DataProvider';
import { Suspense } from "react"; 
import { YandexMetrica } from "@/components/YandexMetrica";
import AuthGate from "@/components/AuthGate";
import DesktopHeader from "@/components/DesktopHeader";
import LoginSheet from "@/components/LoginSheet";
import StartParamRouter from "@/components/StartParamRouter";
import LangRoot from "@/components/LangRoot";
import { LANG_WAIT } from "@/lib/lang";

// Стандартный шрифт (файлы из пакета @fontsource, без загрузки с Google во время сборки)
const inter = { className: "font-inter" };

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Теннисный челлендж: прогнозы на теннис и сетки турниров ATP и WTA',
    template: '%s · Теннисный челлендж',
  },
  description: DESCRIPTION_RU,
  keywords: [...KEYWORDS_RU, ...KEYWORDS_EN],
  applicationName: 'Теннисный челлендж',
  openGraph: {
    type: 'website', siteName: 'Теннисный челлендж', locale: 'ru_RU', alternateLocale: ['en_US'],
    title: 'Теннисный челлендж: угадывай сетки турниров ATP и WTA',
    description: DESCRIPTION_RU,
    images: [{ url: '/og-2.jpg', width: 1200, height: 630, alt: 'Теннисный челлендж' }],
  },
  twitter: { card: 'summary_large_image', images: ['/og-2.jpg'] },
  // Коды подтверждения из Яндекс Вебмастера и Google Search Console (они публичные, кладутся в Coolify)
  verification: {
    yandex: process.env.NEXT_PUBLIC_YANDEX_VERIFICATION || undefined,
    google: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION || undefined,
  },
  formatDetection: { telephone: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // 👇 ГЛАВНОЕ ИСПРАВЛЕНИЕ: suppressHydrationWarning
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LANG_WAIT }} />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
        {/* Своя копия SDK мини-аппа (Bot API 8.0, из @twa-dev/sdk): telegram.org в РФ без VPN часто не открывается */}
        <script src="/telegram-web-app.js" async />
      </head>
      <body className={`${inter.className} bg-pc-base text-pc-text antialiased`}>
        <DataProvider>
          <LangRoot />
          <Toaster position="top-center" toastOptions={{
            className: 'font-onest',
            style: { background: '#232A38', color: '#F2F5FA', borderRadius: 16, fontSize: 15, lineHeight: '20px', boxShadow: '0 0 0 1px rgba(190, 215, 255, 0.12)' },
            success: { iconTheme: { primary: '#B8F227', secondary: '#0B0E14' } },
            error: { iconTheme: { primary: '#FD2652', secondary: '#F2F5FA' } },
          }} />
          
          {/* Метрика */}
          <Suspense fallback={null}>
             <YandexMetrica />
          </Suspense>

          <AuthGate>
            <DesktopHeader />
            {children}
            <Navigation />
            <LoginSheet />
            <StartParamRouter />
          </AuthGate>
        </DataProvider>
      </body>
    </html>
  );
}