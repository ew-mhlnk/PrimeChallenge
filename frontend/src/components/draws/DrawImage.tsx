import type { CSSProperties } from 'react';
import { FONT } from '@/components/predictions/banners';

// Картинка основной сетки для поста в канале. Рисует next/og (app/draws/[id]/image/route.tsx): только flex и position.
// Верхняя половина сетки слева, нижняя справа, линии сходятся к финалу в центре, как в бумажной сетке.

export type DrawSlot = { kind: 'player' | 'q' | 'bye'; seed: string; name: string; country: string };
export type DrawCard = {
  name: string; category: string; tour: 'ATP' | 'WTA' | ''; surface: string; country: string; dates: string; slots: DrawSlot[];
};

// 4:5 — самая высокая картинка, которую лента Telegram показывает целиком. Вдвое крупнее Telegram всё равно сожмёт
export const SIZE = { width: 1080, height: 1350 };
const PART = 32;
const BASE = '#0B0E14', SURFACE = '#141923', CHIP = '#232A38', TEXT = '#F2F5FA', MUTED = '#C9D0DC', DIM = '#7E889B', LIME = '#B8F227';
const LINE = '#3A4458';
// Игроки из этих стран выделены лаймом, больше на картинке лайма нет: канал русскоязычный. Страна приходит с листа Players, у туров флаг бывает нейтральным
const OURS = new Set(['RU', 'BY', 'KZ']), OURS_ROW = '#1E2719';
const TOUR = { ATP: '#1677FF', WTA: '#7C3AED', '': CHIP };

export const partsOf = (card: DrawCard) => Math.max(1, card.slots.length / PART);
export const partOf = (card: DrawCard, part: number) =>
  (partsOf(card) === 1 ? card.slots : card.slots.slice((part - 1) * PART, part * PART));

const PAD = 40, TOP = 232, BOTTOM = 88;
const COLUMN = 404, STEP = (SIZE.width / 2 - PAD - COLUMN) / 4;
const AREA = SIZE.height - TOP - BOTTOM;

const abs = (s: CSSProperties): CSSProperties => ({ position: 'absolute', display: 'flex', ...s });

/** Символов, которых нет в шрифте, next/og ищет в интернете, поэтому их убираем. Тильды и умляуты в шрифте есть */
const clean = (s: string) => s.replace(/[^A-Za-zÀ-ÿА-Яа-яЁё0-9 .,'’&()–-]/g, '').replace(/\s+/g, ' ').trim();
/** Имя не влезает: сокращаем первое слово, фамилию не трогаем */
const short = (name: string, chars: number) => {
  const text = clean(name), [first, ...rest] = text.split(' ');
  return text.length <= chars || !rest.length ? text : `${first[0]}. ${rest.join(' ')}`;
};
const fit = (text: string, size: number, chars: number) => Math.floor(Math.min(size, (size * chars) / Math.max(text.length, 1)));

function Player({ s, flags, height }: { s: DrawSlot; flags: Record<string, string>; height: number }) {
  const name = s.kind === 'player' ? short(s.name, 21) : s.kind === 'bye' ? 'BYE' : 'Квалифаер';
  const flag = s.country ? flags[s.country] : undefined;
  const ours = OURS.has(s.country);
  const seeded = /^\d+$/.test(s.seed);
  return (
    <div style={{ display: 'flex', alignItems: 'center', height, padding: '0 16px', background: ours ? OURS_ROW : SURFACE }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {flag ? <img src={flag} width={28} height={28} alt="" style={{ borderRadius: 28, marginRight: 12 }} />
        : <div style={{ display: 'flex', width: 28, height: 28, borderRadius: 28, background: CHIP, marginRight: 12 }} />}
      <div style={{
        display: 'flex', fontSize: fit(name, 24, 23), lineHeight: 1.2, fontWeight: seeded ? 800 : 600, letterSpacing: -0.3, whiteSpace: 'nowrap',
        color: ours ? LIME : s.kind === 'player' ? TEXT : DIM,
      }}>{name}</div>
      {s.seed && <div style={{ display: 'flex', fontSize: seeded ? 22 : 18, fontWeight: 800, marginLeft: 12, color: seeded ? MUTED : DIM }}>{clean(s.seed)}</div>}
    </div>
  );
}

/** Половина сетки: матчи столбцом и линии к центру. right — зеркально */
function Half({ slots, flags, right }: { slots: DrawSlot[]; flags: Record<string, string>; right: boolean }) {
  const matches = slots.length / 2, cell = AREA / matches;
  const gap = Math.min(12, cell * 0.1), row = Math.min((cell - gap) / 2, 64);
  const side = (x: number): CSSProperties => (right ? { right: x } : { left: x });
  const lines = [];
  // Круг r: 2^r матчей сходятся в один. Последний отрезок доходит до середины картинки
  for (let count = matches, r = 0; count >= 1; count /= 2, r++) {
    const from = PAD + COLUMN + r * STEP, h = AREA / count, last = count === 1;
    for (let i = 0; i < count; i++) {
      const y = TOP + h * (i + 0.5);
      lines.push(<div key={`h${r}-${i}`} style={abs({ ...side(from), top: y - 1, width: last ? SIZE.width / 2 - from : STEP, height: 2, background: LINE })} />);
      if (!last && i % 2 === 0) lines.push(<div key={`v${r}-${i}`} style={abs({ ...side(from + STEP - 1), top: y - 1, width: 2, height: h + 2, background: LINE })} />);
    }
  }
  return (
    <div style={abs({ left: 0, top: 0, width: SIZE.width, height: SIZE.height })}>
      {lines}
      {Array.from({ length: matches }, (_, i) => (
        <div key={i} style={abs({
          ...side(PAD), top: TOP + cell * (i + 0.5) - row, width: COLUMN, height: row * 2, flexDirection: 'column',
          background: SURFACE, borderRadius: 14, overflow: 'hidden',
        })}>
          <Player s={slots[i * 2]} flags={flags} height={row - 1} />
          <div style={{ display: 'flex', height: 2, background: BASE }} />
          <Player s={slots[i * 2 + 1]} flags={flags} height={row - 1} />
        </div>
      ))}
    </div>
  );
}

export function DrawImage({ card, part, flags, logo }: { card: DrawCard; part: number; flags: Record<string, string>; logo: string }) {
  const slots = partOf(card, part), parts = partsOf(card), name = clean(card.name);
  const label = parts === 2 ? (part === 1 ? 'Верхняя половина' : 'Нижняя половина') : parts > 2 ? `${part}-я четверть` : 'Основная сетка';
  const about = [card.dates, card.surface].map(clean).filter(Boolean).join(', ');
  const flag = card.country ? flags[card.country] : undefined;
  return (
    <div style={{ display: 'flex', position: 'relative', width: '100%', height: '100%', background: BASE, color: TEXT, fontFamily: FONT }}>
      <div style={abs({ left: 0, top: 0, width: SIZE.width, height: 10, background: TOUR[card.tour] ?? CHIP })} />
      <div style={abs({ left: PAD, top: 46, width: SIZE.width - PAD * 2, alignItems: 'center', justifyContent: 'space-between' })}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={{ display: 'flex', background: TOUR[card.tour] ?? CHIP, borderRadius: 12, padding: '7px 16px', fontSize: 24, lineHeight: 1.2, fontWeight: 800, marginRight: 18 }}>{clean(card.category.replace('-', ' '))}</div>
          <div style={{ display: 'flex', fontSize: 26, fontWeight: 600, color: MUTED }}>{about}</div>
        </div>
        <div style={{ display: 'flex', fontSize: 26, fontWeight: 800, color: MUTED }}>{label}</div>
      </div>
      <div style={abs({ left: PAD, top: 108, width: SIZE.width - PAD * 2, alignItems: 'center' })}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {flag && <img src={flag} width={60} height={60} alt="" style={{ borderRadius: 60, marginRight: 20 }} />}
        <div style={{ display: 'flex', fontSize: fit(name, 80, 20), lineHeight: 1.15, fontWeight: 900, letterSpacing: -2, whiteSpace: 'nowrap' }}>{name}</div>
      </div>
      <Half slots={slots.slice(0, slots.length / 2)} flags={flags} right={false} />
      <Half slots={slots.slice(slots.length / 2)} flags={flags} right />
      <div style={abs({ left: PAD, bottom: 26, width: SIZE.width - PAD * 2, alignItems: 'center', justifyContent: 'space-between' })}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} height={38} alt="" />
        <div style={{ display: 'flex', fontSize: 24, fontWeight: 600, color: MUTED }}>tennischallenge.online</div>
      </div>
    </div>
  );
}
