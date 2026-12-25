FROM node:20-alpine

WORKDIR /app

# --- ВАЖНОЕ ДОПОЛНЕНИЕ ---
# 1. Объявляем аргумент (он придет из Coolify)
ARG NEXT_PUBLIC_YANDEX_METRICA_ID
# 2. Превращаем его в ENV, чтобы Next.js использовал его при 'npm run build'
ENV NEXT_PUBLIC_YANDEX_METRICA_ID=$NEXT_PUBLIC_YANDEX_METRICA_ID
# Адрес бэкенда для прокси /api (например https://api.tennischallenge.online)
ARG API_URL
ENV API_URL=$API_URL
# Коды подтверждения сайта в Яндекс Вебмастере и Google Search Console (необязательно)
ARG NEXT_PUBLIC_YANDEX_VERIFICATION
ENV NEXT_PUBLIC_YANDEX_VERIFICATION=$NEXT_PUBLIC_YANDEX_VERIFICATION
ARG NEXT_PUBLIC_GOOGLE_VERIFICATION
ENV NEXT_PUBLIC_GOOGLE_VERIFICATION=$NEXT_PUBLIC_GOOGLE_VERIFICATION
# ------------------------

COPY package*.json ./
# npm молча пропускает необязательные пакеты, если они не скачались, и при этом завершается успешно.
# Без @next/swc-*-musl сборка Next.js падает, а Docker запоминает неполный слой, и Redeploy не помогает.
# sharp так же нужен карточкам предсказаний. Поэтому проверяем, что модули загружаются, и до трёх раз ставим зависимости заново.
RUN for i in 1 2 3; do \
      npm ci && node -e "require('@next/swc-linux-' + process.arch + '-musl');require('sharp')" && exit 0; \
      echo "Зависимости установились не полностью, попытка $i из 3"; sleep 5; \
    done; exit 1
COPY . .
RUN npm run build

EXPOSE 3000
# Coolify переводит игроков на новую версию, только когда сайт начал отвечать, а старую до этого не выключает.
# Одной строкой: так её читает Coolify.
HEALTHCHECK --interval=3s --timeout=5s --start-period=60s --retries=5 CMD wget -q -O /dev/null http://127.0.0.1:3000/robots.txt
# Без npm: так сигнал остановки доходит до Next.js, и он сначала отвечает на начатые запросы
CMD ["node", "node_modules/next/dist/bin/next", "start"]
