import type { Card } from '@/lib/predictions';
import type { Lang } from '@/lib/predictionsText';

/** Карточка по коду, только на сервере. null — такой карточки нет. */
export async function fetchCard(code: string, lang: Lang): Promise<Card | null> {
  const api = (process.env.API_URL || '').replace(/\/$/, '');
  const r = await fetch(`${api}/predictions/card/${encodeURIComponent(code)}?lang=${lang}`, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Карточка предсказаний: ответ ${r.status}`);
  return (await r.json()) as Card;
}
