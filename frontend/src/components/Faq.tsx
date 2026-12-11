import type { QA } from '@/lib/seo';

// Вопросы-ответы: текст всегда в HTML (его читают поисковики), раскрытие через <details>
export default function Faq({ title, items }: { title: string; items: QA[] }) {
  return (
    <section className="mx-auto w-full max-w-[760px] px-6 pb-20 lg:px-0">
      <h2 className="text-[24px] font-bold tracking-[-0.02em] lg:text-[28px]">{title}</h2>
      <div className="mt-6 divide-y divide-white/[0.07] rounded-[24px] border border-white/[0.07] bg-[#1C1C1E]/60">
        {items.map((x) => (
          <details key={x.q} className="faq group px-5 lg:px-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15px] font-semibold text-white outline-none focus-visible:text-[#00B2FF] lg:text-[16px] [&::-webkit-details-marker]:hidden">
              <h3>{x.q}</h3>
              <span aria-hidden className="faq-chevron flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#8E8E93]">
                <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 4.5 6 7.5l3-3" /></svg>
              </span>
            </summary>
            <p className="pb-5 pr-8 text-[14px] leading-[1.55] text-[#A1A1A6] lg:text-[15px]">{x.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
