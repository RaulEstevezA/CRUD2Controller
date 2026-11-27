#!/usr/bin/env bash
# Builds the Java projects in a clean container with Maven and runs the controllers' tests. Maven downloads
# are cached in a Docker volume between runs.
#
# Usage: verification/runners/java.sh <scenario-folder>...
# Exit status: 0 when every project passes, 1 otherwise.
set -u

IMAGE="maven:3.9-eclipse-temurin-21"
status=0
for folder in "$@"; do
  name="$(basename "$folder")"
  echo "== $name"
  if docker run --rm \
    -v "$(cd "$folder" && pwd)":/project:ro \
    -v crud2controller-maven-cache:/root/.m2 \
    "$IMAGE" sh -c '
      set -e
      cp -r /project /work && cd /work
      mvn -q -B -ntp test -Dtest="*ControllerTest" -Dsurefire.failIfNoSpecifiedTests=false
    '; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    status=1
  fi
done
exit $status
