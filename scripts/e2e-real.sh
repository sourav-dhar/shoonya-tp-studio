#!/usr/bin/env bash
# The real-backend tests (e2e-real/, projects contract then real) against the running preview (TESTING.md, "Real backend").
#   scripts/preview.sh up --reset --ci-env --no-frontend
#   scripts/e2e-real.sh [--rebuild] [playwright arguments]
# Builds build-real/ (the preview bundle) when it is missing or with --rebuild: after a change under src/, use --rebuild.
# Exit 2: another API port; 3: no preview answers; otherwise the build's or Playwright's own.
# Bash 3.2 compatible (macOS).
set -u

cd "$(dirname "$0")/.." || exit 2

REBUILD=0
if [ "${1:-}" = --rebuild ]; then
  REBUILD=1
  shift
fi

if [ "${PREVIEW_API_PORT:-8010}" != 8010 ]; then
  echo "e2e-real: the bundle is built for http://localhost:8010 (npm run build:preview): unset PREVIEW_API_PORT" >&2
  exit 2
fi

if [ "$REBUILD" = 1 ] || [ ! -f build-real/index.html ]; then
  BUILD_PATH=build-real npm run build:preview || exit $?
fi

code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://localhost:8010/users/account/me/fetch/)"
if [ "$code" != 401 ]; then
  echo "e2e-real: no backend on http://localhost:8010: start the preview: scripts/preview.sh up --reset --ci-env --no-frontend" >&2
  exit 3
fi
if [ "$(cat ops/preview/.state/env 2> /dev/null)" != ci ]; then
  echo "e2e-real: warning: the preview does not run as CI does: scripts/preview.sh up --ci-env --no-frontend" >&2
fi

flags="$(node scripts/ci/pw-projects.js flags real)" || exit 2
# shellcheck disable=SC2086  # one --project per word
E2E_REAL=1 exec npx playwright test $flags "$@"
