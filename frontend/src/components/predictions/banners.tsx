import type { CSSProperties } from 'react';
import type { Lang } from '@/lib/lang';
import { TEXTS } from '@/lib/predictionsText';
import { Card, CardAnswer, EXTRA_PLATE, plateOf } from '@/lib/predictions';

// Баннеры «Мои предсказания»: вертикальный для сторис и горизонтальный для превью ссылки.
// Их рисует next/og (app/predictions/[code]/image/route.tsx): только flex и position, у каждого блока с детьми display: flex.
// Чтобы сменить дизайн, достаточно поправить StoryBanner или LinkBanner, данные приходят готовыми.

export type BannerProps = {
  card: Card;
  lang: Lang;
  /** Имя без символов, которых нет в шрифте; может быть пустым */
  name: string;
  /** Код страны → картинка флага */
  flags: Record<string, string>;
  logo: string;
};

const BASE = '#0B0E14', TEXT = '#F2F5FA', LIME = '#B8F227', BLUE = '#1677FF', VIOLET = '#7C3AED';
// Кириллица и латиница с цифрами лежат в разных файлах, поэтому у них разные имена
export const FONT = 'OnestCyrillic, OnestLatin';
const SITE = 'tennischallenge.online';

const abs = (s: CSSProperties): CSSProperties => ({ position: 'absolute', display: 'flex', ...s });

/** Год с «эхом»: одна и та же надпись, сдвинутая слоями в цветах приложения */
const Year = ({ year, size, step, style }: { year: number; size: number; step: number; style: CSSProperties }) => (
  <div style={{ display: 'flex', position: 'relative', height: size * 0.78 + step * 3, ...style }}>
    {[VIOLET, BLUE, TEXT, LIME].map((color, i) => (
      <div key={color} style={abs({
        left: 0, top: step * (3 - i) - size * 0.13, fontSize: size, lineHeight: 1, fontWeight: 900, letterSpacing: -size * 0.015, color,
      })}>{year}</div>
    ))}
  </div>
);

/** Длинные имена ужимаем, чтобы строка не переносилась */
const fit = (text: string, max: number, chars: number) => Math.min(max, Math.floor((max * chars) / Math.max(text.length, chars)));

const Pick = ({ label, answer, flags, fg, bg, size, chars }: {
  label: string; answer: CardAnswer; flags: Record<string, string>; fg: string; bg: string; size: number; chars: number;
}) => {
  const icon = Math.round(size * 0.95);
  const flag = answer.country ? flags[answer.country] : undefined;
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', width: icon, height: icon, borderRadius: icon / 4,
        background: fg, color: bg, fontSize: size * 0.58, fontWeight: 800, marginRight: size * 0.3,
      }}>{label}</div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {flag && <img src={flag} width={icon} height={icon} alt="" style={{ borderRadius: icon, marginRight: size * 0.3 }} />}
      <div style={{ display: 'flex', fontSize: fit(answer.name, size, chars), fontWeight: 900, lineHeight: 1.1, letterSpacing: -size * 0.025, whiteSpace: 'nowrap' }}>{answer.name}</div>
    </div>
  );
};

/** Чья карточка: имя в плашке над заголовком */
const NameTag = ({ name, size }: { name: string; size: number }) => (name ? (
  <div style={{ display: 'flex' }}>
    <div style={{
      display: 'flex', background: LIME, color: BASE, fontSize: size, lineHeight: 1.2, fontWeight: 800,
      padding: `${size * 0.22}px ${size * 0.6}px`, borderRadius: size, marginBottom: size * 0.5,
    }}>{name}</div>
  </div>
) : null);

/** Дополнительные ответы: по строке на вопрос, слева о чём речь, справа ответ */
const Extras = ({ extras }: { extras: Card['extras'] }) => (
  <div style={{
    display: 'flex', flexDirection: 'column', background: EXTRA_PLATE.bg, color: EXTRA_PLATE.fg,
    padding: '26px 64px 0', borderRadius: '48px 48px 0 0', marginTop: -48, flex: 1,
  }}>
    {extras.map((e) => {
      const text = e.values.join(', ');
      return (
        <div key={e.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 54 }}>
          <div style={{ display: 'flex', fontSize: 28, fontWeight: 600 }}>{e.title}</div>
          <div style={{ display: 'flex', fontSize: fit(text, 34, 27), fontWeight: 900, letterSpacing: -0.6, whiteSpace: 'nowrap' }}>{text}</div>
        </div>
      );
    })}
  </div>
);

export const STORY = { width: 1080, height: 1920 };

export function StoryBanner({ card, lang, name, flags, logo }: BannerProps) {
  const t = TEXTS[lang];
  // С дополнительными ответами всё плотнее, чтобы поместилась ещё одна плашка
  const dense = card.extras.length > 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', background: BASE, color: TEXT, fontFamily: FONT, position: 'relative' }}>
      <div style={{ display: 'flex', flexDirection: 'column', padding: `${dense ? 68 : 104}px 64px 0`, height: dense ? 520 : 684 }}>
        <NameTag name={name} size={38} />
        <div style={{ display: 'flex', fontSize: 76, lineHeight: 1.1, fontWeight: 800, letterSpacing: -2 }}>{t.my}</div>
        <Year year={card.season} size={dense ? 280 : 392} step={dense ? 15 : 22} style={{ marginTop: dense ? 26 : 40 }} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        {card.rows.map((row, i) => {
          const { bg, fg } = plateOf(i);
          return (
            // Плашки во всю ширину, каждая следующая заходит на предыдущую скруглённым краем
            <div key={row.key} style={{
              display: 'flex', flexDirection: 'column', background: bg, color: fg, padding: `${dense ? 20 : 30}px 64px 0`, height: dense ? 238 : 298,
              borderRadius: '48px 48px 0 0', marginTop: i ? -48 : 0,
            }}>
              <div style={{ display: 'flex', fontSize: dense ? 28 : 34, lineHeight: 1.2, fontWeight: 600, marginBottom: dense ? 9 : 14 }}>{row.title}</div>
              <Pick label={t.sides.m} answer={row.m} flags={flags} fg={fg} bg={bg} size={dense ? 48 : 60} chars={20} />
              <div style={{ display: 'flex', height: dense ? 8 : 12 }} />
              <Pick label={t.sides.w} answer={row.w} flags={flags} fg={fg} bg={bg} size={dense ? 48 : 60} chars={20} />
            </div>
          );
        })}
        {dense && <Extras extras={card.extras} />}
      </div>

      <div style={abs({
        left: 0, right: 0, bottom: 0, height: dense ? 204 : 236, background: BASE, borderRadius: '48px 48px 0 0', padding: `${dense ? 34 : 40}px 64px 0`, justifyContent: 'space-between',
      })}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} width={329} height={112} alt="" />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', paddingTop: 12 }}>
          <div style={{ display: 'flex', fontSize: 40, fontWeight: 800 }}>{t.yours}</div>
          <div style={{ display: 'flex', fontSize: 32, fontWeight: 600, color: LIME, marginTop: 8 }}>{SITE}</div>
        </div>
      </div>
    </div>
  );
}

export const LINK = { width: 1200, height: 630 };

export function LinkBanner({ card, lang, name, flags, logo }: BannerProps) {
  const t = TEXTS[lang];
  return (
    <div style={{ display: 'flex', width: '100%', height: '100%', background: BASE, color: TEXT, fontFamily: FONT }}>
      <div style={{ display: 'flex', flexDirection: 'column', width: 540, padding: '44px 0 44px 52px' }}>
        <NameTag name={name} size={24} />
        <div style={{ display: 'flex', fontSize: 42, lineHeight: 1.1, fontWeight: 800, letterSpacing: -1 }}>{t.my}</div>
        <Year year={card.season} size={186} step={12} style={{ marginTop: 26 }} />
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} width={235} height={80} alt="" />
          <div style={{ display: 'flex', fontSize: 26, fontWeight: 600, color: LIME, marginTop: 18 }}>{SITE}</div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        {card.rows.map((row, i) => {
          const { bg, fg } = plateOf(i);
          return (
            <div key={row.key} style={{
              display: 'flex', flexDirection: 'column', background: bg, color: fg, padding: '13px 36px 0', height: 183,
              borderRadius: '30px 0 0 0', marginTop: i ? -24 : 0,
            }}>
              <div style={{ display: 'flex', fontSize: 22, lineHeight: 1.2, fontWeight: 600, marginBottom: 7 }}>{row.title}</div>
              <Pick label={t.sides.m} answer={row.m} flags={flags} fg={fg} bg={bg} size={40} chars={20} />
              <div style={{ display: 'flex', height: 5 }} />
              <Pick label={t.sides.w} answer={row.w} flags={flags} fg={fg} bg={bg} size={40} chars={20} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
