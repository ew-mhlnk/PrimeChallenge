'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from './api';

// Последний ответ каждого запроса хранится в памяти вкладки и в sessionStorage.
// Страница сразу показывает его, а свежие данные подтягивает в фоне,
// поэтому при повторном заходе ничего не крутится.
const memory = new Map<string, unknown>();
const KEY = (path: string) => `pc_admin_cache:${path}`;

export function readCache<T>(path: string): T | undefined {
  if (memory.has(path)) return memory.get(path) as T;
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = sessionStorage.getItem(KEY(path));
    if (raw) {
      const v = JSON.parse(raw) as T;
      memory.set(path, v);
      return v;
    }
  } catch {
    /* пусто */
  }
  return undefined;
}

export function writeCache<T>(path: string, value: T) {
  memory.set(path, value);
  try {
    sessionStorage.setItem(KEY(path), JSON.stringify(value));
  } catch {
    /* переполнение хранилища не страшно */
  }
}

/** data === undefined, пока нет ни кэша, ни ответа. path === null — ничего не грузить. */
export function useCached<T>(path: string | null) {
  const [data, setData] = useState<T | undefined>(() => (path ? readCache<T>(path) : undefined));
  const [refreshing, setRefreshing] = useState(false);
  const current = useRef(path);
  current.current = path;

  const reload = useCallback(async () => {
    if (!path) return;
    setRefreshing(true);
    try {
      const fresh = await api<T>(path);
      writeCache(path, fresh);
      if (current.current === path) setData(fresh);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      if (current.current === path) setRefreshing(false);
    }
  }, [path]);

  useEffect(() => {
    setData(path ? readCache<T>(path) : undefined);
    reload();
  }, [path, reload]);

  const set = useCallback(
    (v: T) => {
      if (path) writeCache(path, v);
      setData(v);
    },
    [path],
  );

  return { data, setData: set, reload, refreshing };
}

export function dropCache(path: string) {
  memory.delete(path);
  try {
    sessionStorage.removeItem(KEY(path));
  } catch {
    /* пусто */
  }
}
