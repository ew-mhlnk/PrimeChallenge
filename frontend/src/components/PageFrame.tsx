'use client';

import { usePathname } from 'next/navigation';

// На компьютере страницы, свёрстанные под телефон, держим колонкой по центру, чтобы не растягивались.
// Главная, админка и сетки турниров сами решают, как раскладываться на широком экране.
export default function PageFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const wide = pathname === '/' || pathname.startsWith('/archive') || pathname.startsWith('/admin') || pathname.startsWith('/login') || pathname === '/en' || pathname.startsWith('/auth/') || pathname.startsWith('/tournament/') || pathname.startsWith('/daily') || pathname.startsWith('/profile');
  return <div className={wide ? '' : 'lg:mx-auto lg:max-w-[720px]'}>{children}</div>;
}
