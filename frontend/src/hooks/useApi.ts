'use client';

import useSWR, { SWRConfiguration } from 'swr';
import { api, ApiError } from '@/lib/api';
import { getSiteUser } from '@/lib/auth';

/** Ключ кэша. Игрок сайта входит в ключ, чтобы после смены аккаунта не показать чужие данные. В Telegram аккаунт один. */
export const apiKey = (url: string) => [url, getSiteUser()?.id ?? null] as const;

/** Путь запроса из ключа кэша: нужен, чтобы обновить сразу группу запросов. */
export const urlOf = (key: unknown): string => (Array.isArray(key) && typeof key[0] === 'string' ? key[0] : '');

/**
 * GET к нашему API с кэшем в памяти: при возврате на экран прошлые данные видны сразу, свежие подтягиваются в фоне.
 * То же происходит, когда игрок возвращается в приложение (см. components/DataProvider.tsx).
 * url = null — пока не загружать.
 */
export function useApi<T>(url: string | null, config?: SWRConfiguration<T, ApiError>) {
  return useSWR<T, ApiError>(url ? apiKey(url) : null, ([u]: readonly [string, number | null]) => api<T>(u), config);
}
