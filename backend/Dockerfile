# Vercel container service for the Laravel backend (see /vercel.json).
FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction
COPY . .
RUN composer dump-autoload --optimize --no-dev --no-interaction

# FrankenPHP (Caddy + PHP) instead of `php artisan serve`, which is single-process and not meant for production.
FROM dunglas/frankenphp:php8.2-alpine
WORKDIR /app
COPY --from=vendor /app /app
# Vercel's filesystem is read-only outside /tmp: log to stderr, and keep Caddy's config/data dirs in /tmp.
ENV APP_ENV=production APP_DEBUG=false LOG_CHANNEL=stderr XDG_CONFIG_HOME=/tmp/config XDG_DATA_HOME=/tmp/data
EXPOSE 80
# Vercel sends traffic to port 80 unless PORT is set in project settings.
CMD ["sh", "-c", "exec frankenphp php-server --root public/ --listen :${PORT:-80}"]
