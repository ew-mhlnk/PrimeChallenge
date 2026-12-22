---
name: design-rules
description: Design and UI rules for PrimeChallenge screens. Use when building, restyling or reviewing any screen or component of the mini app or the site, and before porting a Figma frame to code.
---

# Правила дизайна PrimeChallenge

Источник истины по виду: Figma-файл TennisChallenge, секция «Clean». Код повторяет макет, а правила ниже закрывают то, чего в макете нет: десктоп, состояния, доступность.

## Токены (tailwind.config.js → `pc.*`)

| Токен | Значение | Переменная Figma |
| --- | --- | --- |
| `pc-base` | #0B0E14 | bg/base |
| `pc-surface` | #141923 | bg/surface |
| `pc-chip` | #232A38 | bg/chip |
| `pc-text` | #F2F5FA | text/primary |
| `pc-muted` | #C9D0DC | text/secondary |
| `pc-lime` | #B8F227 | brand/lime, главные кнопки |
| `pc-atp` / `pc-wta` | #1677FF / #7C3AED | tour/atp, tour/wta |
| `pc-stroke` | rgba(190,215,255,.08) | обводка карточек |

Шрифт `font-onest`. Шкала текста (размер/интерлиньяж): Title 28/34, Section 20/26, Headline и Button 17/22, Body 16/24, Callout 15/20, Subhead 14/20, Footnote 13/18, Caption 12/16, Caption 2 10/12.
Поля экрана 16, отступы кратны 4 и 8, между секциями 32. Кнопки 48 высотой, тап-зона от 44 (точки, иконки — расширять псевдоэлементом).

## Раскладка

- Телефон: одна колонка, `px-4`. Планшет (md): колонка до 720px, `px-6`. Компьютер (lg): контейнер 1280px, `px-8`, 12 колонок с промежутком 24, сетка из 2 колонок или 12-колоночная.
- Горизонтальные ленты на телефоне выходят под край экрана (`-mx-4 px-4`, `snap-x`), на компьютере превращаются в колонку или сетку.
- Пример: `src/app/page.tsx` и `src/components/home/*`.
- Каркас экрана с шапкой и кнопкой «Назад»: `src/components/Screen.tsx`. Любой рейтинг с пьедесталом: `src/components/leaderboard/Standings.tsx`.

## Визуальные правила (по Anthony Hobday, «Visual design rules you can safely follow every time»: https://anthonyhobday.com/sideprojects/saferules/)

- Нет чистого чёрного и белого: только токены выше.
- Вложенные скругления: внутренний радиус = внешний минус отступ.
- Внешний отступ контейнера не меньше внутреннего между элементами.
- В тёмном интерфейсе нет отбрасываемых теней: глубину даёт фон светлее. Один способ глубины на весь экран.
- Контур карточки не `border`, а тень-кольцо `0 0 0 1px` с малой прозрачностью плюс блик `inset 0 1px 0` (константа `SURFACE`). Контур контрастирует и с карточкой, и с фоном.
- Крупные заголовки плотнее: 20px `tracking-[-0.01em]`, 28px и выше `tracking-[-0.02em]`. Мелкий текст не сжимаем.
- Заголовки `text-balance`, абзацы `text-pretty`.
- Основной текст не меньше 16px, подписи не меньше 12px (10px только у тегов ATP/WTA).
- Две гарнитуры максимум (Onest + Visby для названий турниров).
- Иконки рядом с текстом приглушены (opacity ~70%).
- Важное — высокий контраст (лаймовая кнопка), структура — низкий.

## Интерфейс и доступность

Полный список правил Vercel: [WEB-INTERFACE-GUIDELINES.md](WEB-INTERFACE-GUIDELINES.md) (MIT, см. VERCEL-LICENSE). Минимум для каждого экрана:

- Видимый фокус: `outline-none focus-visible:ring-2 focus-visible:ring-pc-text`.
- Навигация только через `<Link>`/`<a>`, действия через `<button>`.
- Статус не только цветом: «Угадал»/«Мимо», «LIVE» текстом.
- `tabular-nums` у таймеров, счёта и счётчиков.
- Длинные имена: `min-w-0` + `truncate`.
- Скелетоны той же высоты, что и контент. Пустые состояния с выходом дальше (ссылка в календарь и т. п.).
- Hover только на устройствах с мышью: `[@media(hover:hover)]:hover:…`.

## Моушн

Правила и рецепты — скиллы `animate`, `choreograph`, `review-animations` из `.claude/skills`. Коротко: ease-out `cubic-bezier(0.23,1,0.32,1)`, UI до 300мс, нажатие 120мс `scale(0.97)`, анимируем только `transform` и `opacity`, `MotionConfig reducedMotion="user"`, без входных анимаций на часто открываемых экранах. Константы: `src/components/home/shared.tsx`.

## Какие скиллы звать

Все лежат в `.claude/skills` (MIT, лицензии рядом):
- Моушн: `animate`, `choreograph`, `review-animations`, `interrupt-ui` (Emil Kowalski).
- Полировка: `better-ui`, `better-typography`, `better-colors`, `better-layout`, `better-accessibility` (Jakub Krehel).
- Проверка: `interface-review` перед PR, `viewport-audit` для всех ширин, `break-ui` для длинных имён и пустых списков.
- Справочник правил: `userinterface-wiki` (Raphael Salaja).

## Проверка

Скриншоты Playwright на 390, 768 и 1440 с замоканным `/api/**`, сравнение с кадром Figma. `npx tsc --noEmit` и `npx next build` перед PR.
