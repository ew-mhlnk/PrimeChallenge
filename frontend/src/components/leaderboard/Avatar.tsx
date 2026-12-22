const SIZES = { sm: 'size-10 text-[13px]', md: 'size-12 text-[15px]', lg: 'size-16 text-[20px]' };

/** Инициалы: игрок в круге, комната в скруглённом квадрате */
export function Avatar({ name, size = 'sm', square, onChip }: {
  name: string; size?: keyof typeof SIZES; square?: boolean;
  /** Стоит на поверхности bg/chip: фон темнее, чтобы не слиться */
  onChip?: boolean;
}) {
  const radius = !square ? 'rounded-full' : size === 'lg' ? 'rounded-[20px]' : size === 'md' ? 'rounded-[16px]' : 'rounded-[12px]';
  return (
    <span aria-hidden className={`${SIZES[size]} ${radius} ${onChip ? 'bg-pc-base/50' : 'bg-pc-chip'} flex shrink-0 items-center justify-center font-bold text-pc-muted`}>
      {[...name.trim()].slice(0, 2).join('').toUpperCase()}
    </span>
  );
}
