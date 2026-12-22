/** Склонение после числа: plural(3, 'очко', 'очка', 'очков') → «очка» */
export const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return one;
  return a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
