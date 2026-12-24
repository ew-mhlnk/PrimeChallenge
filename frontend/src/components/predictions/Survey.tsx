'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { BTN_CHIP, EASE_OUT } from '@/components/home/shared';
import { primaryBtn } from '@/components/rooms/Sheet';
import { Answers, NOBODY, plateOf, Poll, Question, SEASON, Side, SIDES } from '@/lib/predictions';
import type { Lang } from '@/lib/lang';
import { TEXTS } from '@/lib/predictionsText';
import { Flag, PlayerPicker } from './PlayerPicker';

// Опрос по шагам: вопрос на цветной плашке и два ответа, М и Ж. Черновик живёт в браузере,
// поэтому гость не теряет ответы, когда уходит на вход.
const DRAFT = `pc_predictions_${SEASON}`;

const readDraft = (): Answers | null => {
  try { return JSON.parse(localStorage.getItem(DRAFT) || 'null') as Answers | null; } catch { return null; }
};
const writeDraft = (a: Answers) => { try { localStorage.setItem(DRAFT, JSON.stringify(a)); } catch { /* приватный режим */ } };
export const clearDraft = () => { try { localStorage.removeItem(DRAFT); } catch { /* приватный режим */ } };

export function Survey({ poll, lang, saving, onSave }: { poll: Poll; lang: Lang; saving: boolean; onSave: (a: Answers) => void }) {
  const t = TEXTS[lang];
  const { impact, selection } = useHapticFeedback();
  const { players } = poll;
  const questions = [...poll.questions, ...poll.extra];
  const isExtra = (i: number) => i >= poll.questions.length;
  const [answers, setAnswers] = useState<Answers>(() => readDraft() ?? poll.mine?.answers ?? {});
  const full = (q: Question) => (q.options ? !!answers[q.key]?.one : SIDES.every((s) => answers[q.key]?.[s]));
  // Продолжаем с первого пропуска: в черновике или в новых вопросах. Всё отвечено — меняет ответы с начала
  const [step, setStep] = useState(() => {
    const i = questions.findIndex((x) => !full(x));
    return i >= 0 ? i : poll.mine ? 0 : questions.length - 1;
  });
  const [picking, setPicking] = useState<Side | null>(null);
  useEffect(() => writeDraft(answers), [answers]);

  const q = questions[step];
  const title = lang === 'en' ? q.title_en : q.title;
  const plate = plateOf(step);
  // Дополнительный вопрос без ответа можно пропустить
  const empty = !Object.values(answers[q.key] ?? {}).some(Boolean);
  const last = step === questions.length - 1;

  const pick = (key: string) => {
    if (!picking) return;
    selection();
    setAnswers({ ...answers, [q.key]: { ...answers[q.key], [picking]: key } });
    // После мужчин сразу женщины, если там ещё пусто
    setPicking(picking === 'm' && !answers[q.key]?.w ? 'w' : null);
  };
  const next = () => {
    impact(last ? 'medium' : 'light');
    if (last) onSave(answers); else setStep(step + 1);
  };

  return (
    <div className="mx-auto flex max-w-[520px] flex-col gap-5">
      <div className="flex gap-1.5" role="img" aria-label={t.step(step + 1, questions.length)}>
        {questions.map((x, i) => (
          <span key={x.key} className={`h-1 flex-1 rounded-full transition-colors duration-200 ${i <= step ? 'bg-pc-lime' : 'bg-pc-chip-hover'}`} />
        ))}
      </div>

      <motion.section key={step} initial={step ? { opacity: 0, x: 16 } : false} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22, ease: EASE_OUT }}
        style={{ background: plate.bg, color: plate.fg }} className="flex min-h-[400px] flex-col justify-between gap-8 rounded-[28px] p-5 lg:p-7">
        <div>
          <p className="text-[15px] font-semibold leading-[20px] tabular-nums">{t.step(step + 1, questions.length)}</p>
          <h2 className="mt-3 text-balance text-[34px] font-black leading-[38px] tracking-[-0.025em] lg:text-[44px] lg:leading-[48px]">{title}</h2>
          {q.private && <p className="mt-3 text-pretty text-[15px] font-medium leading-[20px]">{t.private}</p>}
        </div>
        {q.options ? (
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={title}>
            {q.options.map((o) => {
              const on = answers[q.key]?.one === o.key;
              return (
                <button key={o.key} type="button" role="radio" aria-checked={on}
                  onClick={() => { selection(); setAnswers({ ...answers, [q.key]: { one: o.key } }); }}
                  style={on ? { background: plate.fg, color: plate.onFg } : { boxShadow: `inset 0 0 0 2px ${plate.fg}` }}
                  className="login-press flex min-h-[64px] items-center justify-center text-balance rounded-[20px] px-3 py-2 text-center text-[18px] font-bold leading-[22px] tracking-[-0.01em] outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base">
                  {(lang === 'en' && o.name_en) || o.name}
                </button>
              );
            })}
          </div>
        ) : <div className="flex flex-col gap-3">
          {SIDES.map((s) => {
            const key = answers[q.key]?.[s];
            const player = players[s].find((p) => p.key === key);
            const name = key === NOBODY ? t.nobody : lang === 'en' ? player?.short_en : player?.short;
            return (
              <button key={s} type="button" aria-label={`${t.sideNames[s]}: ${name ?? t.chooseLabel}`} onClick={() => { impact('light'); setPicking(s); }}
                style={name ? { background: plate.fg, color: plate.onFg }
                  : { boxShadow: `inset 0 0 0 2px ${plate.fg}` }}
                className="login-press flex h-[72px] items-center gap-3 rounded-[20px] px-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base">
                <span style={{ background: name ? plate.bg : plate.fg, color: name ? plate.fg : plate.bg }}
                  className="flex size-10 shrink-0 items-center justify-center rounded-[12px] text-[20px] font-extrabold">{t.sides[s]}</span>
                {player?.country && <Flag country={player.country} className="size-8" />}
                <span className="min-w-0 flex-1 truncate text-[18px] font-bold leading-[24px] tracking-[-0.01em] lg:text-[20px] lg:leading-[26px]">
                  {name ?? t.choose}
                </span>
                {!name && <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-70" aria-hidden><path d="M9 6l6 6-6 6" /></svg>}
              </button>
            );
          })}
        </div>}
      </motion.section>

      <div className="flex gap-3">
        {step > 0 && (
          <button type="button" onClick={() => { impact('light'); setStep(step - 1); }}
            className={`login-press h-12 shrink-0 rounded-full px-6 text-[17px] font-semibold leading-[22px] ${BTN_CHIP}`}>{t.back}</button>
        )}
        <button type="button" onClick={next} disabled={saving || (!isExtra(step) && !full(q))} className={primaryBtn}>
          {!last ? (isExtra(step) && empty ? t.skip : t.next) : saving ? t.saving : t.finish}
        </button>
      </div>

      {picking && (
        <PlayerPicker key={picking} lang={lang} title={t.sideNames[picking]} question={q} players={players[picking]}
          value={answers[q.key]?.[picking]} onPick={pick} onClose={() => setPicking(null)} />
      )}
    </div>
  );
}
