'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BTN_CHIP } from '@/components/home/shared';
import { ghostBtn, primaryBtn } from '@/components/rooms/Sheet';
import { imagePath, Mine, versionOf } from '@/lib/predictions';
import { plural } from '@/lib/plural';
import { canShareToStory, saveImage, shareLink, shareToStory } from '@/lib/sharePredictions';

/** Готовая карточка: вертикальный баннер и кнопки «Поделиться», «В сторис», «Скачать». */
export function Result({ mine, isOpen, left, onEdit }: { mine: Mine; isOpen: boolean; left: number; onEdit: () => void }) {
  const { impact } = useHapticFeedback();
  const [stories, setStories] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => setStories(canShareToStory()), []);
  const version = versionOf(mine);
  const chip = `login-press flex min-h-12 flex-1 items-center justify-center rounded-full px-4 text-[17px] font-semibold leading-[22px] disabled:opacity-50 ${BTN_CHIP}`;

  const share = async () => {
    impact('medium');
    try {
      if (await shareLink(mine.code, version) === 'copied') toast.success('Ссылка скопирована');
    } catch { toast.error('Не получилось поделиться'); }
  };
  const save = async () => {
    impact('light');
    setSaving(true);
    try { await saveImage(mine.code, version); } catch { toast.error('Не получилось скачать картинку'); }
    setSaving(false);
  };

  return (
    <div className="mx-auto grid max-w-[400px] gap-5 lg:max-w-[880px] lg:grid-cols-[400px_1fr] lg:items-center lg:gap-12">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imagePath(mine.code, 'story', version)} width={1080} height={1920} alt="Карточка с твоими предиктами"
        className="h-auto w-full rounded-[24px] bg-pc-surface shadow-[0_0_0_1px_rgba(190,215,255,0.12)]" />
      <div className="flex flex-col gap-3">
        <h2 className="text-balance text-[28px] font-bold leading-[34px] tracking-[-0.02em]">Предикты приняты</h2>
        <p className="mb-2 text-pretty text-[16px] leading-[24px] text-pc-muted">
          Отправь друзьям и сравни, кто лучше чувствует сезон. В конце года сверим ответы.
        </p>
        <button type="button" onClick={share} className={primaryBtn}>Поделиться</button>
        <div className="flex gap-3">
          {stories && <button type="button" onClick={() => { impact('light'); shareToStory(mine.code, version); }} className={chip}>В сторис</button>}
          <button type="button" onClick={save} disabled={saving} className={chip}>{saving ? 'Готовим…' : 'Скачать'}</button>
        </div>
        {isOpen && <button type="button" onClick={() => { impact('light'); onEdit(); }} className={left > 0 ? `${chip} w-full` : ghostBtn}>
          {left > 0 ? `Ответить ещё на ${left} ${plural(left, 'вопрос', 'вопроса', 'вопросов')}` : 'Изменить ответы'}
        </button>}
      </div>
    </div>
  );
}
