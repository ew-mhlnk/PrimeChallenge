import { api } from '@/lib/api';
import { cardPath, imagePath, SEASON } from '@/lib/predictions';
import type { Lang } from '@/lib/lang';
import { TEXTS } from '@/lib/predictionsText';

// Поделиться предсказаниями: картинкой там, где это можно, иначе ссылкой на страницу карточки.

const FILE = `tennis-challenge-${SEASON}.png`;

const telegram = () => {
  const tg = window.Telegram?.WebApp;
  return tg?.initData ? tg : null;
};
const absolute = (path: string) => `${window.location.origin}${path}`;
const cancelled = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

type Shared = 'shared' | 'copied' | 'cancelled' | 'bot';
const phone = () => matchMedia('(pointer: coarse)').matches;
const send = (lang: Lang, prepared: boolean) =>
  api<{ message_id?: string; sent?: boolean }>('/api/predictions/share', { method: 'POST', body: JSON.stringify({ lang, prepared }) });

/** Готовое сообщение бота с картинкой: игрок выбирает чат. false — Telegram его не отправил, но и игрок не отказывался */
function shareMessage(tg: TelegramWebApp, id: string): Promise<'shared' | 'cancelled' | false> {
  return new Promise((resolve) => {
    const done = (r: 'shared' | 'cancelled' | false) => { tg.offEvent?.('shareMessageFailed', failed); resolve(r); };
    const failed = (e: { error?: string }) => done(e?.error === 'USER_DECLINED' ? 'cancelled' : false);
    tg.onEvent?.('shareMessageFailed', failed);
    // Причина отказа приходит событием, поэтому false из callback ждёт его
    tg.shareMessage!(id, (sent) => (sent ? done('shared') : setTimeout(() => done('cancelled'), 300)));
  });
}

/** Файл с карточкой для системного меню телефона. Готовим заранее: меню открывается только сразу после нажатия */
export async function shareFile(code: string, version: number, lang: Lang): Promise<File | null> {
  if (telegram() || !phone() || !navigator.canShare) return null;
  const r = await fetch(imagePath(code, 'photo', version, lang));
  if (!r.ok) return null;
  const file = new File([await r.blob()], FILE.replace('.png', '.jpg'), { type: 'image/jpeg' });
  return navigator.canShare({ files: [file] }) ? file : null;
}

/** Поделиться карточкой. В Telegram уходит картинка с подписью, на телефоне она же через системное меню,
 *  а где картинку передать нельзя — ссылка на карточку. */
export async function shareCard(code: string, version: number, lang: Lang, file: File | null): Promise<Shared> {
  const text = TEXTS[lang].shareText(SEASON);
  const url = absolute(cardPath(code, version, lang));
  const tg = telegram();
  if (tg) {
    try {
      const prepared = !!tg.shareMessage && !!tg.isVersionAtLeast?.('8.0');
      const r = await send(lang, prepared);
      if (!r.message_id) return 'bot';
      const result = await shareMessage(tg, r.message_id);
      if (result) return result;
      await send(lang, false);
      return 'bot';
    } catch { /* бот не смог — делимся ссылкой */ }
    if (tg.openTelegramLink) {
      tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
      return 'shared';
    }
  }
  if (navigator.share) {
    // С картинкой адрес кладём в текст: отдельное поле url многие приложения теряют
    const data = file ? { files: [file], text: `${text}\n${absolute('/predictions')}` } : { text, url };
    try { await navigator.share(data); return 'shared'; } catch (e) { if (cancelled(e)) return 'cancelled'; }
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
    if (tg.downloadFile && tg.isVersionAtLeast?.('8.0')) tg.downloadFile({ url: `${url}&download=1`, file_name: FILE });
    else if (tg.openLink) tg.openLink(url);
    return;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error('Картинка не загрузилась');
  const blob = await r.blob();
  const file = new File([blob], FILE, { type: 'image/png' });
  if (phone() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (cancelled(e)) return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = FILE;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
