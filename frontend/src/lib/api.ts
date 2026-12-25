import { waitAuth } from '@/lib/auth';
import { serverText } from '@/lib/serverText';

/** Ответ сервера с ошибкой: текст из detail и код, чтобы экраны отличали «нет доступа» от «нет сети». */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const RESEND_AFTER_MS = [1000, 2000, 4000, 8000];

/**
 * fetch для сохранений, которые можно спокойно отправить дважды: сервер на секунды пропал (выкатка новой версии,
 * обрыв связи) — пробуем ещё раз, игрок этого не замечает. Свои отказы API отдаёт в JSON, их не повторяем.
 * needed: нужен ли ещё этот запрос. Если игрок уже выбрал другое, старый выбор не должен прийти последним.
 */
async function fetchAgain(url: string, init: RequestInit, needed: () => boolean): Promise<Response> {
  for (const wait of RESEND_AFTER_MS) {
    try {
      const r = await fetch(url, init);
      if (r.ok || r.headers.get('content-type')?.includes('json')) return r;
    } catch { /* нет связи */ }
    await new Promise((done) => setTimeout(done, wait));
    if (!needed()) throw new Error('Outdated');
  }
  return fetch(url, init);
}

/** Запрос к нашему API: ждёт вход, подставляет Authorization, на ошибке бросает ApiError. resend — см. fetchAgain. */
export async function api<T>(url: string, { resend, ...init }: RequestInit & { resend?: () => boolean } = {}): Promise<T> {
  const auth = await waitAuth();
  const request: RequestInit = {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(auth ? { Authorization: auth } : {}),
      ...init.headers,
    },
  };
  const r = await (resend ? fetchAgain(url, request, resend) : fetch(url, request));
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail;
    throw new ApiError(typeof detail === 'string' ? serverText(detail) : serverText('Что-то пошло не так'), r.status);
  }
  return data as T;
}
