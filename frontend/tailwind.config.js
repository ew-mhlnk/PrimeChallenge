/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        // Подключаем наши переменные из layout.tsx
        cyber: ['var(--font-cyber)', 'sans-serif'],
        visby: ['var(--font-visby)', 'sans-serif'],
        onest: ['"Onest Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      // Цвета shadcn/ui. Переменные заданы только внутри .admin (см. globals.css),
      // поэтому мини-апп эти классы не затрагивают.
      colors: {
        // Токены нового дизайна (Figma TennisChallenge, секция Clean), 1:1 с переменными макета
        pc: {
          base: '#0B0E14',       // bg/base
          // Состояния: hover на 4–6% светлее, нажатие на 3–4% темнее базового цвета
          surface: { DEFAULT: '#141923', hover: '#1C2333', press: '#10141C' }, // bg/surface
          chip: { DEFAULT: '#232A38', hover: '#2D3647', press: '#1B212C' },    // bg/chip
          text: '#F2F5FA',       // text/primary
          muted: '#C9D0DC',      // text/secondary
          'on-accent': '#0B0E14',// text/on-accent
          lime: { DEFAULT: '#B8F227', hover: '#C9F75C', press: '#A0D81A' }, // brand/lime
          atp: '#1677FF',        // tour/atp
          blue: '#0F66E6',       // синяя плитка дашборда: tour/atp темнее, чтобы мелкий текст читался
          wta: '#7C3AED',        // tour/wta
          live: '#FD2652',
          stroke: 'rgba(190, 215, 255, 0.08)',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        success: 'hsl(var(--success))',
        warning: 'hsl(var(--warning))',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
