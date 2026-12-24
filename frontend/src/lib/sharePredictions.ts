import { cardPath, imagePath, SEASON } from '@/lib/predictions';
import type { Lang } from '@/lib/lang';
import { TEXTS } from '@/lib/predictionsText';

// Поделиться предсказаниями. Ссылка ведёт на страницу карточки: мессенджер сам покажет в превью горизонтальный баннер.

const FILE = `tennis-challenge-${SEASON}.png`;

const telegram = () => {
  const tg = window.Telegram?.WebApp;
  return tg?.initData ? tg : null;
};
const absolute = (path: string) => `${window.location.origin}${path}`;
const cancelled = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/** Отправить ссылку: в Telegram выбор чата, на телефоне системное меню, иначе копируем. */
export async function shareLink(code: string, version: number, lang: Lang): Promise<'shared' | 'copied' | 'cancelled'> {
  const text = TEXTS[lang].shareText(SEASON);
  const url = absolute(cardPath(code, version, lang));
  const tg = telegram();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
    return 'shared';
  }
  if (navigator.share) {
    try { await navigator.share({ text, url }); return 'shared'; } catch (e) { if (cancelled(e)) return 'cancelled'; }
  }
  await navigator.clipboard.writeText(url);
  return 'copied';
}

/** Можно ли открыть редактор сторис Telegram прямо из мини-аппа (Bot API 7.8, только телефоны) */
export function canShareToStory(): boolean {
  const tg = telegram();
  return !!tg?.shareToStory && !!tg.isVersionAtLeast?.('7.8') && /^(ios|android)/.test(tg.platform ?? '');
}

export function shareToStory(code: string, version: number, lang: Lang) {
  telegram()?.shareToStory?.(absolute(imagePath(code, 'story', version, lang)), { text: TEXTS[lang].shareText(SEASON) });
}

/** Сохранить вертикальную картинку: в Telegram его окном загрузки, на телефоне через системное меню, иначе файлом. */
export async function saveImage(code: string, version: number, lang: Lang) {
  const url = absolute(imagePath(code, 'story', version, lang));
  const tg = telegram();
  if (tg) {
    if (tg.downloadFile && tg.isVersionAtLeast?.('8.0')) tg.downloadFile({ url, file_name: FILE });
    else if (tg.openLink) tg.openLink(url);
    return;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error('Картинка не загрузилась');
  const blob = await r.blob();
  const file = new File([blob], FILE, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (cancelled(e)) return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = FILE;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
