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
RUN npm ci
COPY . .
RUN npm run build

EXPOSE 3000
CMD ["npm", "start"]