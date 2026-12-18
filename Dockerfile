ARG UKULELE_IMAGE=ghcr.io/justinfreitas/ukulele:latest

FROM --platform=$BUILDPLATFORM node:22-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci --legacy-peer-deps

COPY . .
RUN rm -f .env .env.* \
    && unset EXPO_PUBLIC_UKULELE_API_TOKEN EXPO_PUBLIC_UKULELE_API_URL \
    && npm run build:web \
    && test -f dist/index.html

FROM ${UKULELE_IMAGE}
COPY --from=builder --chown=999:999 /app/dist /opt/ukulele/static
ENV SPRING_WEB_RESOURCES_STATIC_LOCATIONS="file:/opt/ukulele/static/,classpath:/static/"
