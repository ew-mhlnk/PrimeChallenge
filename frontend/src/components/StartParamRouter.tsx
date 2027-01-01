'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Мини-апп открыли по ссылке t.me/<бот>?startapp=room_<код> — сразу ведём в комнату.
// ?startapp=predictions — в предсказания на сезон, ?startapp=t_<id> — в сетку турнира (посты в канале).
export default function StartParamRouter() {
  const router = useRouter();
  useEffect(() => {
    let tries = 0;
    const t = setInterval(() => {
      const p = window.Telegram?.WebApp?.initDataUnsafe?.start_param;
      if (p || ++tries > 20) clearInterval(t);
      if (!p || sessionStorage.getItem('pc_start_done') === p) return;
      sessionStorage.setItem('pc_start_done', p);
      const m = p.match(/^room_([a-z0-9]+)$/i);
      if (m) router.push(`/rooms/${m[1].toLowerCase()}`);
      const tour = p.match(/^t_(\d+)$/);
      if (tour) router.push(`/tournament/${tour[1]}`);
      if (p === 'predictions') router.push('/predictions');
    }, 100);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
