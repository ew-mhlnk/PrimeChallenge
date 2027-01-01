import { ImageResponse } from 'next/og';
import { DrawImage, DrawCard, partOf, partsOf, SIZE } from '@/components/draws/DrawImage';
import { loadFlags, loadFonts, loadLogo, toJpeg } from '@/lib/ogAssets';

// Картинка основной сетки для поста в Telegram-канале: ?token=…&part=1. Сетки больше 32 делятся на части.
// Просит её сервер один раз на пост (backend/services/draw_post.py), поэтому здесь ничего не храним.

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const token = query.get('token') || '';
  const part = Number(query.get('part') || 1);
  if (!/^\d+$/.test(id) || !/^[0-9a-f]+$/.test(token)) return new Response('Нет такой сетки', { status: 404 });

  const api = (process.env.API_URL || '').replace(/\/$/, '');
  const r = await fetch(`${api}/draw-cards/${id}?token=${token}`, { cache: 'no-store' });
  if (r.status === 404) return new Response('Нет такой сетки', { status: 404 });
  if (!r.ok) throw new Error(`Сетка для картинки: ответ ${r.status}`);
  const card = (await r.json()) as DrawCard;
  if (!Number.isInteger(part) || part < 1 || part > partsOf(card)) return new Response('Нет такой части', { status: 404 });

  const slots = partOf(card, part);
  const [fonts, flags, logo] = await Promise.all([loadFonts(), loadFlags([card.country, ...slots.map((s) => s.country)]), loadLogo()]);
  const image = new ImageResponse(<DrawImage card={card} part={part} flags={flags} logo={logo} />, { ...SIZE, fonts });
  const body = await toJpeg(new Uint8Array(await image.arrayBuffer()));
  return new Response(body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' } });
}
