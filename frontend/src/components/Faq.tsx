import type { QA } from '@/lib/seo';
import { SURFACE } from '@/components/home/shared';

// Вопросы-ответы: текст всегда в HTML (его читают поисковики), раскрытие через <details>
export default function Faq({ title, items }: { title: string; items: QA[] }) {
  return (
    <section className="mx-auto w-full max-w-[720px] px-4 pb-20 md:px-6 lg:max-w-[760px] lg:px-0">
      <h2 className="text-balance text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-pc-text">{title}</h2>
      <div className={`mt-6 divide-y divide-pc-stroke rounded-[24px] ${SURFACE}`}>
        {items.map((x) => (
          <details key={x.q} className="faq group px-5 lg:px-6">
            <summary className="-mx-2 flex cursor-pointer list-none items-center justify-between gap-4 rounded-[12px] px-2 py-4 text-[16px] font-semibold leading-[22px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-text [&::-webkit-details-marker]:hidden">
              <h3>{x.q}</h3>
              <span aria-hidden className="faq-chevron flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-pc-chip text-pc-muted">
                <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 4.5 6 7.5l3-3" /></svg>
              </span>
            </summary>
            <p className="text-pretty pb-5 pr-8 text-[15px] leading-[22px] text-pc-muted">{x.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
