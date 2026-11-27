#!/usr/bin/env bash
# Builds the TypeScript projects in a clean container: installs their dependencies, checks the types of the
# CRUD and the controllers, and runs the controllers' tests with Vitest. npm downloads are cached in a
# Docker volume between runs.
#
# Usage: verification/runners/node.sh <scenario-folder>...
# Exit status: 0 when every project passes, 1 otherwise.
set -u

IMAGE="node:24-alpine"
status=0
for folder in "$@"; do
  name="$(basename "$folder")"
  echo "== $name"
  if docker run --rm \
    -v "$(cd "$folder" && pwd)":/project:ro \
    -v crud2controller-npm-cache:/root/.npm \
    -e NPM_CONFIG_UPDATE_NOTIFIER=false -e NO_COLOR=1 \
    "$IMAGE" sh -c '
      set -e
      cp -r /project /work && cd /work
      npm install --no-audit --no-fund --loglevel=error
      npx tsc --noEmit
      npx vitest run test/controllers
    '; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    status=1
  fi
done
exit $status
