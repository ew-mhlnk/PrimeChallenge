import { useState, useEffect } from 'react';
import { getSiteUser, inTelegram } from '@/lib/auth';
import { getLang } from '@/lib/lang';

// Текущий игрок: в мини-аппе из Telegram, на сайте — из входа (Telegram-виджет или Яндекс).
interface User {
  id: number;
  firstName: string;
  username?: string;
  photoUrl?: string;
}

interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

export default function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const initializeAuth = async () => {
      try {
        // Ждём скрипт Telegram недолго: на сайте его WebApp есть, но initData пустой
        for (let i = 0; i < 10 && !window.Telegram?.WebApp; i++) await new Promise((r) => setTimeout(r, 100));
        const telegram = window.Telegram?.WebApp;
        if (telegram && inTelegram()) {
          telegram.ready();
          const tg = telegram.initDataUnsafe.user as unknown as TelegramUser;
          if (tg) setUser({ id: tg.id, firstName: tg.first_name, username: tg.username, photoUrl: tg.photo_url });
          if (telegram.initData) {
            await fetch('/api/auth/', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ initData: telegram.initData, lang: getLang() }),
            });
          }
          return;
        }
        const site = getSiteUser();
        if (site) setUser({ id: site.id, firstName: site.first_name, username: site.username, photoUrl: site.photo_url });
      } catch (err) {
        console.error('Auth error:', err);
        setError('Auth failed');
      } finally {
        setIsLoading(false);
      }
    };
    initializeAuth();
  }, []);

  return { user, isLoading, error };
}
