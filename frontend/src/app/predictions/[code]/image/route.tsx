import { ImageResponse } from 'next/og';
import { fetchCard } from '@/lib/predictionCard';
import type { Card } from '@/lib/predictions';
import { Lang, toLang } from '@/lib/lang';
import { loadFlags, loadFonts, loadLogo, toJpeg } from '@/lib/ogAssets';
import { LINK, LinkBanner, STORY, StoryBanner } from '@/components/predictions/banners';

// Картинка с предсказаниями: ?format=story (1080×1920) link (1200×630, превью ссылки)
// или photo (та же story в JPEG: другой формат в сообщениях бота Telegram не принимает). Язык ?lang=en, &download=1 — сохранить файлом.

/** Эмодзи и редкие символы next/og пытается скачать из интернета, поэтому в имени оставляем только то, что есть в шрифте */
const cleanName = (raw: string) => {
  const name = raw.replace(/[^A-Za-zА-Яа-яЁё0-9 ._'-]/g, '').replace(/\s+/g, ' ').trim();
  return name.length > 18 ? `${name.slice(0, 17).trim()}.` : name;
};

// Одну карточку просят по нескольку раз: экран, «Поделиться», превью. Рисуем один раз, храним последние CACHE картинок
const CACHE = 80;
const drawn = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

function cached(key: string, make: () => Promise<Uint8Array<ArrayBuffer>>) {
  const hit = drawn.get(key) ?? make();
  drawn.delete(key);
  drawn.set(key, hit);
  hit.catch(() => drawn.delete(key));
  if (drawn.size > CACHE) drawn.delete(drawn.keys().next().value!);
  return hit;
}

async function draw(card: Card, lang: Lang, link: boolean) {
  const [fonts, flags, logo] = await Promise.all([loadFonts(), loadFlags(card.rows.flatMap((r) => [r.m.country, r.w.country])), loadLogo()]);
  const props = { card, lang, name: cleanName(card.name), flags, logo };
  const image = new ImageResponse(link ? <LinkBanner {...props} /> : <StoryBanner {...props} />, { ...(link ? LINK : STORY), fonts });
  return new Uint8Array(await image.arrayBuffer());
}

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const query = new URL(request.url).searchParams;
  const lang = toLang(query.get('lang'));
  const card = await fetchCard(code, lang);
  if (!card) return new Response('Карточка не найдена', { status: 404 });

  const format = query.get('format');
  // Ключ — сама карточка: сменились ответы или имя, рисуем заново
  const key = `${lang}|${code}|${JSON.stringify(card)}`;
  const png = () => cached(`${format === 'link' ? 'link' : 'story'}|${key}`, () => draw(card, lang, format === 'link'));
  const jpeg = format === 'photo';
  const body = jpeg ? await cached(`photo|${key}`, async () => toJpeg(await png())) : await png();

  const headers: Record<string, string> = {
    'Content-Type': jpeg ? 'image/jpeg' : 'image/png',
    // В адресе есть версия ответов (?v=), но код живёт весь сезон, поэтому кэш не вечный
    'Cache-Control': 'public, max-age=86400',
  };
  if (query.get('download')) {
    // Этих заголовков ждёт окно загрузки Telegram
    headers['Content-Disposition'] = `attachment; filename="tennis-challenge-${card.season}.${jpeg ? 'jpg' : 'png'}"`;
    headers['Access-Control-Allow-Origin'] = 'https://web.telegram.org';
  }
  return new Response(body, { headers });
}
