#!/usr/bin/env bash
# Builds the C# projects in a clean container with the .NET SDK and runs the controllers' tests (xUnit v3,
# only the Controllers namespace). NuGet downloads are cached in a Docker volume between runs.
#
# Usage: verification/runners/dotnet.sh <scenario-folder>...
# Exit status: 0 when every project passes, 1 otherwise.
set -u

IMAGE="mcr.microsoft.com/dotnet/sdk:10.0"
status=0
for folder in "$@"; do
  name="$(basename "$folder")"
  echo "== $name"
  if docker run --rm \
    -e DOTNET_CLI_TELEMETRY_OPTOUT=1 \
    -e DOTNET_NOLOGO=1 \
    -e NUGET_PACKAGES=/nuget \
    -v "$(cd "$folder" && pwd)":/project:ro \
    -v crud2controller-nuget-cache:/nuget \
    "$IMAGE" sh -c '
      set -e
      cp -r /project /work && cd /work
      tests="$(find tests -name "*.Tests.csproj" | head -1)"
      dotnet build "$tests" --nologo -v quiet
      namespace="$(basename "$tests" .csproj).Controllers"
      if find "$(dirname "$tests")/Controllers" -name "*.cs" 2>/dev/null | grep -q .; then
        dotnet run --project "$tests" --no-build -- -namespace "$namespace"
      else
        # Controllers over concrete classes get no tests: they only have to build
        dotnet build --nologo -v quiet "$(find src -name "*.csproj" | head -1)"
      fi
    '; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    status=1
  fi
done
exit $status
