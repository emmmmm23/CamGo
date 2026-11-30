# Vercel container service for the Laravel backend (see /vercel.json).
FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction
COPY . .
RUN composer dump-autoload --optimize --no-dev --no-interaction

FROM php:8.2-cli-alpine
WORKDIR /app
COPY --from=vendor /app /app
# Vercel's filesystem is read-only outside /tmp, so log to stderr instead of storage/logs.
ENV APP_ENV=production APP_DEBUG=false LOG_CHANNEL=stderr
EXPOSE 80
# Vercel sends traffic to port 80 unless PORT is set in project settings.
CMD ["sh", "-c", "exec php artisan serve --host=0.0.0.0 --port=${PORT:-80} --no-reload"]
