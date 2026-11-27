#!/usr/bin/env bash
# Generates every verification scenario and builds each project with its real tools, in Docker, running the
# controllers' tests.
#
# Usage: verification/run.sh [scenario-id-prefix]
# Exit status: 0 when every scenario passes. Then record them in web/src/core/generators/verified.ts.
set -u
cd "$(dirname "$0")"

node --experimental-strip-types --no-warnings generate.mjs "${1:-}" || exit 1

status=0
for folder in .work/"${1:-}"*/; do
  name="$(basename "$folder")"
  case "$name" in
    java-*) ./runners/java.sh "$folder" || status=1 ;;
    python-*) ./runners/python.sh "$folder" || status=1 ;;
    typescript-*) ./runners/node.sh "$folder" || status=1 ;;
    csharp-*) ./runners/dotnet.sh "$folder" || status=1 ;;
    php-*) ./runners/php.sh "$folder" || status=1 ;;
  esac
done
exit $status
