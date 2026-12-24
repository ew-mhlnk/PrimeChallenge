import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchCard } from '@/lib/predictionCard';
import type { Card } from '@/lib/predictions';
import { toLang } from '@/lib/predictionsText';
import { LINK, LinkBanner, STORY, StoryBanner } from '@/components/predictions/banners';

// Картинка с предсказаниями: ?format=story (1080×1920) или link (1200×630, превью ссылки), язык ?lang=en.

const file = (...path: string[]) => readFile(join(process.cwd(), ...path));

// Шрифт читаем один раз на процесс. Кириллица и латиница лежат в разных файлах
const fontFiles = ([600, 800, 900] as const).flatMap((weight) =>
  [['OnestCyrillic', 'cyrillic'], ['OnestLatin', 'latin']].map(([name, subset]) => ({ weight, name, path: `onest-${subset}-${weight}-normal.woff` })));
let fontsOnce: ReturnType<typeof readFonts> | null = null;
const readFonts = () => Promise.all(fontFiles.map(async ({ weight, name, path }) => (
  { name, weight, style: 'normal' as const, data: await file('assets', 'fonts', path) })));
const loadFonts = () => (fontsOnce ??= readFonts());

const svg = (data: Buffer) => `data:image/svg+xml;base64,${data.toString('base64')}`;

async function loadFlags(card: Card): Promise<Record<string, string>> {
  const codes = new Set(card.rows.flatMap((r) => [r.m.country, r.w.country]).filter((c): c is string => !!c && /^[A-Z]{2}$/.test(c)));
  // Страны игроков из справочника вводят руками: если такого флага нет, рисуем без него
  const flags = await Promise.all([...codes].map(async (c) => [c, await file('public', 'flags', `${c}.svg`).then(svg).catch(() => '')]));
  return Object.fromEntries(flags.filter(([, src]) => src));
}

/** Эмодзи и редкие символы next/og пытается скачать из интернета, поэтому в имени оставляем только то, что есть в шрифте */
const cleanName = (raw: string) => {
  const name = raw.replace(/[^A-Za-zА-Яа-яЁё0-9 ._'-]/g, '').replace(/\s+/g, ' ').trim();
  return name.length > 18 ? `${name.slice(0, 17).trim()}.` : name;
};

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const query = new URL(request.url).searchParams;
  const lang = toLang(query.get('lang'));
  const card = await fetchCard(code, lang);
  if (!card) return new Response('Карточка не найдена', { status: 404 });

  const link = query.get('format') === 'link';
  const [fonts, flags, logo] = await Promise.all([loadFonts(), loadFlags(card), file('public', 'logo.svg').then(svg)]);
  const props = { card, lang, name: cleanName(card.name), flags, logo };

  return new ImageResponse(link ? <LinkBanner {...props} /> : <StoryBanner {...props} />, {
    ...(link ? LINK : STORY),
    fonts,
    // В адресе есть версия ответов (?v=), но код живёт весь сезон, поэтому кэш не вечный
    headers: { 'Cache-Control': 'public, max-age=86400' },
  });
}
