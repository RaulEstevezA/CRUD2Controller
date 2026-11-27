#!/usr/bin/env bash
# Builds the PHP projects in a clean container: installs their dependencies with Composer, checks the syntax
# of every file and runs the controllers' tests with PHPUnit. Composer downloads are cached in a Docker
# volume between runs.
#
# Usage: verification/runners/php.sh <scenario-folder>...
# Exit status: 0 when every project passes, 1 otherwise.
set -u

IMAGE="crud2controller-php:8.5"
if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  docker build --quiet -t "$IMAGE" - >/dev/null <<'DOCKERFILE' || exit 1
FROM php:8.5-cli
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
ADD --chmod=0755 https://github.com/mlocati/docker-php-extension-installer/releases/latest/download/install-php-extensions /usr/local/bin/
RUN install-php-extensions pdo_pgsql pdo_mysql zip mongodb
DOCKERFILE
fi

status=0
for folder in "$@"; do
  name="$(basename "$folder")"
  echo "== $name"
  if docker run --rm \
    -e COMPOSER_CACHE_DIR=/composer-cache \
    -v "$(cd "$folder" && pwd)":/project:ro \
    -v crud2controller-composer-cache:/composer-cache \
    "$IMAGE" sh -c '
      set -e
      cp -r /project /work && cd /work
      composer update --no-interaction --no-progress --quiet
      find . -path ./vendor -prune -o -name "*.php" -print0 | xargs -0 -n1 php -l >/dev/null
      if [ -d tests/Controllers ] || [ -d tests/Controller ]; then
        vendor/bin/phpunit --colors=never --no-configuration --bootstrap vendor/autoload.php tests/Controller*
      fi
    '; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    status=1
  fi
done
exit $status
