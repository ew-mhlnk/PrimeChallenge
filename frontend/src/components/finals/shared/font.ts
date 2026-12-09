import '@fontsource-variable/montserrat/wght.css';

// Шрифт из дизайна подключен только для экранов итогового турнира.
// Файлы шрифта лежат в пакете (@fontsource), а не качаются с Google во время сборки:
// Google иногда отдаёт ссылки, на которых сборка Next падает.
export const finalsFont = { className: 'font-finals' };
