#!/usr/bin/env bash
# Builds the Python projects in a clean container: installs their dependencies, compiles every module and
# runs the controllers' tests with pytest. Pip downloads are cached in a Docker volume between runs.
#
# Usage: verification/runners/python.sh <scenario-folder>...
# Exit status: 0 when every project passes, 1 otherwise.
set -u

IMAGE="python:3.12-slim"
status=0
for folder in "$@"; do
  name="$(basename "$folder")"
  echo "== $name"
  if docker run --rm \
    -v "$(cd "$folder" && pwd)":/project:ro \
    -v crud2controller-pip-cache:/root/.cache/pip \
    "$IMAGE" sh -c '
      set -e
      cp -r /project /work && cd /work
      pip install --quiet --disable-pip-version-check --root-user-action=ignore -r requirements-dev.txt
      python -m compileall -q .
      python -m pytest -q -p no:cacheprovider tests/test_*_controller.py
    '; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    status=1
  fi
done
exit $status
