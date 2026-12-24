'use client';

import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BTN_CHIP } from '@/components/home/shared';
import { ghostBtn, primaryBtn } from '@/components/rooms/Sheet';
import { imagePath, Mine, versionOf } from '@/lib/predictions';
import type { Lang } from '@/lib/lang';
import { TEXTS } from '@/lib/predictionsText';
import { canShareToStory, saveImage, shareCard, shareFile, shareToStory } from '@/lib/sharePredictions';

/** Готовая карточка: вертикальный баннер и кнопки «Поделиться», «В сторис», «Скачать». */
export function Result({ mine, lang, isOpen, left, onEdit }: { mine: Mine; lang: Lang; isOpen: boolean; left: number; onEdit: () => void }) {
  const t = TEXTS[lang];
  const { impact } = useHapticFeedback();
  const [stories, setStories] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const file = useRef<File | null>(null);
  useEffect(() => setStories(canShareToStory()), []);
  const version = versionOf(mine);
  useEffect(() => {
    let stale = false;
    file.current = null;
    shareFile(mine.code, version, lang).then((f) => { if (!stale) file.current = f; }).catch(() => { /* поделимся ссылкой */ });
    return () => { stale = true; };
  }, [mine.code, version, lang]);
  const chip = `login-press flex min-h-12 flex-1 items-center justify-center rounded-full px-4 text-[17px] font-semibold leading-[22px] disabled:opacity-50 ${BTN_CHIP}`;

  const share = async () => {
    impact('medium');
    setSharing(true);
    try {
      const result = await shareCard(mine.code, version, lang, file.current);
      if (result === 'copied') toast.success(t.copied);
      if (result === 'bot') toast.success(t.inBot, { duration: 6000 });
    } catch { toast.error(t.shareFail); }
    setSharing(false);
  };
  const save = async () => {
    impact('light');
    setSaving(true);
    try { await saveImage(mine.code, version, lang); } catch { toast.error(t.downloadFail); }
    setSaving(false);
  };

  return (
    <div className="mx-auto grid max-w-[400px] gap-5 lg:max-w-[880px] lg:grid-cols-[400px_1fr] lg:items-center lg:gap-12">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imagePath(mine.code, 'story', version, lang)} width={1080} height={1920} alt={t.cardAlt}
        className="h-auto w-full rounded-[24px] bg-pc-surface shadow-[0_0_0_1px_rgba(190,215,255,0.12)]" />
      <div className="flex flex-col gap-3">
        <h2 className="text-balance text-[28px] font-bold leading-[34px] tracking-[-0.02em]">{t.accepted}</h2>
        <p className="mb-2 text-pretty text-[16px] leading-[24px] text-pc-muted">
          {t.acceptedText}
        </p>
        <button type="button" onClick={share} disabled={sharing} className={primaryBtn}>{sharing ? t.preparing : t.share}</button>
        <div className="flex gap-3">
          {stories && <button type="button" onClick={() => { impact('light'); shareToStory(mine.code, version, lang); }} className={chip}>{t.story}</button>}
          <button type="button" onClick={save} disabled={saving} className={chip}>{saving ? t.preparing : t.download}</button>
        </div>
        {isOpen && <button type="button" onClick={() => { impact('light'); onEdit(); }} className={left > 0 ? `${chip} w-full` : ghostBtn}>
          {left > 0 ? t.answerMore(left) : t.edit}
        </button>}
      </div>
    </div>
  );
}
