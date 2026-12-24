import { waitAuth } from '@/lib/auth';
import { serverText } from '@/lib/serverText';

/** Ответ сервера с ошибкой: текст из detail и код, чтобы экраны отличали «нет доступа» от «нет сети». */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Запрос к нашему API: ждёт вход, подставляет Authorization, на ошибке бросает ApiError. */
export async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const auth = await waitAuth();
  const r = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(auth ? { Authorization: auth } : {}),
      ...init.headers,
    },
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail;
    throw new ApiError(typeof detail === 'string' ? serverText(detail) : serverText('Что-то пошло не так'), r.status);
  }
  return data as T;
}
