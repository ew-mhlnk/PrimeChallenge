import type { Metadata } from 'next';
import { SEASON } from '@/lib/predictions';

const title = `Предсказания на теннисный сезон ${SEASON}`;
const description = 'Кто закончит год первой ракеткой, возьмёт Итоговый турнир, впервые выиграет Большой шлем и войдёт в топ-10? Ответь до первого матча, в конце года сверим.';

export const metadata: Metadata = {
  title, description,
  alternates: { canonical: '/predictions' },
  openGraph: { title, description, images: [{ url: '/og-2.jpg', width: 1200, height: 630 }] },
};

export default function PredictionsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
