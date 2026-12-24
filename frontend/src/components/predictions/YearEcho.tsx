/** Год с цветным «эхом», как на баннере. Размер задаёт className (text-[..]), colors идут от дальнего слоя к верхнему. */
export const YearEcho = ({ year, colors, step, className = '' }: { year: number; colors: string[]; step: number; className?: string }) => (
  <span aria-hidden className={`pointer-events-none block select-none font-black leading-none tracking-[-0.03em] ${className}`}>
    <span className="relative block">
      {colors.map((color, i) => (
        <span key={color} className={i ? 'absolute inset-0' : 'block'} style={{ color, transform: `translateY(${(colors.length - 1 - i) * step}px)` }}>{year}</span>
      ))}
    </span>
  </span>
);
