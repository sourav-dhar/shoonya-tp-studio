#!/usr/bin/env bash
# Runs the preview seed inside the running web container, with the accounts file on stdin (so no password is ever on a
# command line or in the environment), and saves what it printed.
#   scripts/seed/run-seed.sh [<compose file>...]        (default: ops/preview/compose.preview.yml)
# Environment: PREVIEW_PROJECT (default shoonya-preview; must start with shoonya-preview), SEED_ACCOUNTS (default
#   ops/preview/.state/accounts.local.json), SEED_MANIFEST_OUT (default ops/preview/.state/manifest.json).
# Writes the seed's stdout and stderr to ops/preview/.state/seed.log (mode 600) and shows its stderr and its "SEED OK"
# line; writes the SEED_MANIFEST json to SEED_MANIFEST_OUT. Exit code: the seed's (3-7 are guard refusals, see
# scripts/seed/seed_preview.py); 1 when the seed exited 0 without a manifest line; 2 when the accounts file is missing.
# Bash 3.2 compatible (macOS).
set -u

cd "$(git rev-parse --show-toplevel)" || exit 2
PROJECT="${PREVIEW_PROJECT:-shoonya-preview}"
case "$PROJECT" in
  shoonya-preview*) ;;
  *) echo "PREVIEW_PROJECT must start with shoonya-preview" >&2; exit 2 ;;
esac
STATE="ops/preview/.state"
ACCOUNTS_FILE="${SEED_ACCOUNTS:-$STATE/accounts.local.json}"
MANIFEST_OUT="${SEED_MANIFEST_OUT:-$STATE/manifest.json}"
if [ $# -eq 0 ]; then
  set -- ops/preview/compose.preview.yml
fi
FILE_ARGS=()
for f in "$@"; do FILE_ARGS+=(-f "$f"); done
[ -f "$ACCOUNTS_FILE" ] || { echo "no accounts file at $ACCOUNTS_FILE: run scripts/preview.sh up" >&2; exit 2; }

umask 077
mkdir -p "$STATE"
OUT_FILE="$(mktemp)"
ERR_FILE="$(mktemp)"
trap 'rm -f "$OUT_FILE" "$ERR_FILE"' EXIT

RUNPY="import runpy; runpy.run_path('/seed/seed_preview.py', run_name='__main__')"
docker compose -p "$PROJECT" "${FILE_ARGS[@]}" exec -T web python manage.py shell -c "$RUNPY" < "$ACCOUNTS_FILE" > "$OUT_FILE" 2> "$ERR_FILE"
CODE=$?

cat "$OUT_FILE" "$ERR_FILE" > "$STATE/seed.log"
chmod 600 "$STATE/seed.log"
cat "$ERR_FILE" >&2
grep '^SEED OK' "$OUT_FILE"

if [ "$CODE" -ne 0 ]; then
  exit "$CODE"
fi
MANIFEST="$(sed -n 's/^SEED_MANIFEST //p' "$OUT_FILE" | tail -1)"
if [ -z "$MANIFEST" ]; then
  echo "the seed ended without a manifest line (see $STATE/seed.log)" >&2
  exit 1
fi
printf '%s\n' "$MANIFEST" > "$MANIFEST_OUT"
chmod 600 "$MANIFEST_OUT"
exit 0
