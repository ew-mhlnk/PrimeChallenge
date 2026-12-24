'use client';

import { motion } from 'framer-motion';
import { EASE_OUT } from '@/components/home/shared';
import { useT } from '@/hooks/useT';

/** Подсказка на экране: одна мысль и крестик. Появляется один раз, пока игрок её не закроет или не выполнит. */
export default function Hint({ text, onClose, className = '' }: { text: string; onClose: () => void; className?: string }) {
  const t = useT();
  return (
    <motion.div role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: EASE_OUT }}
      className={`flex items-start gap-3 rounded-[20px] bg-pc-chip py-3 pl-4 pr-3 font-onest text-pc-text shadow-[0_0_0_1px_rgba(190,215,255,0.16)] ${className}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-pc-lime" aria-hidden>
        <path d="M9 18h6M10 21.5h4M12 2.5a6.5 6.5 0 0 0-4 11.6c.7.6 1 1.2 1 1.9h6c0-.7.3-1.3 1-1.9a6.5 6.5 0 0 0-4-11.6z" />
      </svg>
      <p className="min-w-0 flex-1 text-pretty text-[15px] font-medium leading-[20px]">{text}</p>
      <button type="button" onClick={onClose} aria-label={t('Закрыть подсказку', 'Close the hint')}
        className="relative -my-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-pc-muted outline-none transition-colors duration-150 before:absolute before:-inset-2.5 focus-visible:ring-2 focus-visible:ring-pc-text [@media(hover:hover)]:hover:text-pc-text">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </motion.div>
  );
}
