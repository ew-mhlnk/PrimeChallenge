import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

// Шрифты, флаги и логотип для картинок, которые рисует next/og. Только на сервере.

const file = (...path: string[]) => readFile(join(process.cwd(), ...path));
const svg = (data: Buffer) => `data:image/svg+xml;base64,${data.toString('base64')}`;

// Шрифт читаем один раз на процесс. Кириллица и латиница лежат в разных файлах
const fontFiles = ([600, 800, 900] as const).flatMap((weight) =>
  [['OnestCyrillic', 'cyrillic'], ['OnestLatin', 'latin']].map(([name, subset]) => ({ weight, name, path: `onest-${subset}-${weight}-normal.woff` })));
let fontsOnce: ReturnType<typeof readFonts> | null = null;
const readFonts = () => Promise.all(fontFiles.map(async ({ weight, name, path }) => (
  { name, weight, style: 'normal' as const, data: await file('assets', 'fonts', path) })));
export const loadFonts = () => (fontsOnce ??= readFonts());

export const loadLogo = () => file('public', 'logo.svg').then(svg);

/** Код страны → картинка. Страны из справочника вводят руками: если такого флага нет, рисуем без него */
export async function loadFlags(countries: (string | null | undefined)[]): Promise<Record<string, string>> {
  const codes = new Set(countries.filter((c): c is string => !!c && /^[A-Z]{2}$/.test(c)));
  const flags = await Promise.all([...codes].map(async (c) => [c, await file('public', 'flags', `${c}.svg`).then(svg).catch(() => '')]));
  return Object.fromEntries(flags.filter(([, src]) => src));
}

export const toJpeg = async (png: Uint8Array) =>
  new Uint8Array(await sharp(png).jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer());
