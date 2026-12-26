import type { Metadata } from 'next';

// Превью ссылки-приглашения в мессенджерах: название комнаты
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const api = (process.env.API_URL || '').replace(/\/$/, '');
  let name = '';
  try {
    const r = await fetch(`${api}/rooms/${encodeURIComponent(code)}`, { next: { revalidate: 300 } });
    if (r.ok) name = (await r.json()).name || '';
  } catch { /* без названия */ }
  const title = name ? `Комната «${name}»` : 'Комната друзей';
  const description = 'Тебя позвали в комнату Теннисного челленджа: угадывайте сетки турниров и соревнуйтесь в своей таблице.';
  return {
    title: { absolute: `${title} · Теннисный челлендж` },
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, images: [{ url: '/og-2.jpg', width: 1200, height: 630 }] },
  };
}

export default function RoomLayout({ children }: { children: React.ReactNode }) {
  return children;
}
