'use client';

import { useMemo, useState } from 'react';
import Sheet, { OPTION, OPTION_OFF, OPTION_ON } from '@/components/rooms/Sheet';
import { SearchInput } from '@/components/Screen';
import type { Lang } from '@/lib/lang';
import { TEXTS } from '@/lib/predictionsText';
import { NOBODY, Player, Question } from '@/lib/predictions';

/** До этого места порядок в списке совпадает с рейтингом, дальше номер не показываем */
const RANKED = 150;
/** Столько строк показываем сразу, остальных находят поиском */
const SHOWN = 160;

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

/** Слово подходит, если есть в имени или если имя записано с инициалом: «павел» находит «П. Котов» */
const matches = (name: string, words: string[]) => (!words.length || words.some((w) => name.includes(w))) &&
  words.every((w) => name.includes(w) || name.split(' ').some((x) => x.length === 2 && x.endsWith('.') && x[0] === w[0]));
const nameOf = (p: Player) => norm(`${p.name} ${p.en}`);

export const Flag = ({ country, className = 'size-7' }: { country: string; className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/flags/${country}.svg`} alt="" loading="lazy" className={`shrink-0 rounded-full ${className}`} />
);

/** Окно выбора игрока: поиск на русском и английском, порядок по рейтингу. Для вопросов «впервые» остаются только подходящие. */
export function PlayerPicker({ lang, title, question, players, value, onPick, onClose }: {
  lang: Lang; title: string; question: Question; players: Player[]; value?: string; onPick: (key: string) => void; onClose: () => void;
}) {
  const t = TEXTS[lang];
  const [q, setQ] = useState('');
  const allowed = useMemo(() => players.filter((p) =>
    (!question.exclude || !p[question.exclude]) && (!question.country || p.country === question.country)
    && (!question.top || p.order <= question.top) && (!question.below || p.order > question.below)), [players, question]);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const found = allowed.filter((p) => matches(nameOf(p), words));
  const row = (key: string) => `flex h-14 w-full items-center gap-3 rounded-[14px] px-3 text-left ${OPTION} ${value === key ? OPTION_ON : OPTION_OFF}`;

  return (
    <Sheet open onClose={onClose} title={title} closeLabel={t.close}>
      <p className="-mt-2 mb-4 text-pretty text-[15px] leading-[20px] text-pc-muted">{lang === 'en' ? question.title_en : question.title}</p>
      <SearchInput value={q} onChange={setQ} placeholder={t.search} maxLength={40} />
      <div className="scrollbar-hide -mx-1 mt-3 flex h-[min(440px,calc(100dvh-330px))] min-h-[180px] flex-col gap-2 overflow-y-auto overscroll-contain p-1">
        {question.nobody && !words.length && (
          <button type="button" aria-pressed={value === NOBODY} onClick={() => onPick(NOBODY)} className={row(NOBODY)}>
            <span className="w-7 shrink-0 text-center text-[17px] leading-[22px] text-pc-muted" aria-hidden>–</span>
            <span className="text-[17px] font-semibold leading-[22px]">{t.nobody}</span>
          </button>
        )}
        {found.slice(0, SHOWN).map((p) => (
          <button key={p.key} type="button" aria-pressed={value === p.key} onClick={() => onPick(p.key)} className={`${row(p.key)} shrink-0`}>
            {p.country ? <Flag country={p.country} /> : <span className="size-7 shrink-0 rounded-full bg-pc-chip" aria-hidden />}
            <span className="min-w-0 flex-1 truncate text-[17px] font-semibold leading-[22px]">{lang === 'en' ? p.en : p.name}</span>
            <span className="text-[13px] leading-[18px] tabular-nums text-pc-muted">{p.order <= RANKED ? t.rank(p.order) : ''}</span>
          </button>
        ))}
        {found.length > SHOWN && <p className="py-4 text-center text-pretty text-[14px] leading-[20px] text-pc-muted">{t.moreBySearch}</p>}
        {!found.length && (
          <p className="py-8 text-center text-pretty text-[15px] leading-[20px] text-pc-muted">
            {question.exclude && players.some((p) => p[question.exclude!] && matches(nameOf(p), words))
              ? (question.exclude === 'slam' ? t.hasSlam : t.wasTop10)
              : t.notFound}
          </p>
        )}
      </div>
    </Sheet>
  );
}
