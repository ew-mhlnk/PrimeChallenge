import type { Metadata } from "next";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/onest/wght.css";
import localFont from 'next/font/local';
import "./globals.css";
import { SITE_URL, DESCRIPTION_RU, KEYWORDS_RU, KEYWORDS_EN } from "@/lib/seo";
import Navigation from '@/components/Navigation';
import { Toaster } from 'react-hot-toast';
import { TournamentProvider } from '@/context/TournamentContext';
import { ProfileProvider } from '@/context/ProfileContext';
import { Suspense } from "react"; 
import { YandexMetrica } from "@/components/YandexMetrica";
import AuthGate from "@/components/AuthGate";
import DesktopHeader from "@/components/DesktopHeader";
import PageFrame from "@/components/PageFrame";
import LoginSheet from "@/components/LoginSheet";
import StartParamRouter from "@/components/StartParamRouter";

// Стандартный шрифт (файлы из пакета @fontsource, без загрузки с Google во время сборки)
const inter = { className: "font-inter" };

// --- КАСТОМНЫЕ ШРИФТЫ ---
// Убедитесь, что файлы лежат в public/fonts/
const cyberBrush = localFont({
  src: '../../public/fonts/CyberBrush.otf', 
  variable: '--font-cyber',
  display: 'swap',
});

const visby = localFont({
  src: '../../public/fonts/VisbyCF.otf', 
  variable: '--font-visby',
  display: 'swap',
});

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
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Теннисный челлендж' }],
  },
  twitter: { card: 'summary_large_image', images: ['/og.png'] },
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
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
        {/* Своя копия SDK мини-аппа (Bot API 8.0, из @twa-dev/sdk): telegram.org в РФ без VPN часто не открывается */}
        <script src="/telegram-web-app.js" async />
      </head>
      
      {/* 👇 Восстановил классы шрифтов и фона, чтобы дизайн работал */}
      <body className={`
        ${inter.className} 
        ${cyberBrush.variable} 
        ${visby.variable} 
        bg-[#141414] text-white antialiased
      `}>
        <TournamentProvider>
          <ProfileProvider>
            <Toaster position="top-center" />
            
            {/* Метрика */}
            <Suspense fallback={null}>
               <YandexMetrica />
            </Suspense>

            <AuthGate>
              <DesktopHeader />
              <PageFrame>{children}</PageFrame>
              <Navigation />
              <LoginSheet />
              <StartParamRouter />
            </AuthGate>
          </ProfileProvider>
        </TournamentProvider>
      </body>
    </html>
  );
}