#!/usr/bin/env bash
# check-build.sh <build-dir> <api-origin>
# The checks the server's smoke step makes, made here first so a release the server would refuse is never published:
#   index.html of at least 500 bytes with id="root", <title>Shoonya TP Studio</title> and a /static/js/main.* script
#   that exists; asset-manifest.json parses and every file it lists exists; total size between 1 MB and 200 MB;
#   no source map (any case), no dot file or directory, no service worker, no HTML file but index.html, no file over
#   50 MB, and every file is listed in the manifest or is one of the named public files (ALLOWED_PUBLIC below); <api-origin> is https://host (letters, digits, dots, hyphens only) and occurs inside static/js.
# Prints "check-build: OK" or "check-build: FAILED <reason>" (exit 1; exit 2 for bad arguments). The origin is a masked
# secret in CI: it is never printed, not even in a refusal.
set -euo pipefail
export LC_ALL=C

fail() { echo "check-build: FAILED $*"; exit 1; }

if [ "$#" -ne 2 ]; then
  echo "usage: check-build.sh <build-dir> <api-origin>" >&2
  exit 2
fi
build="${1%/}"
origin="$2"

[ -d "$build" ] || fail "build directory not found"
index="$build/index.html"
[ -f "$index" ] || fail "index.html is missing"
[ "$(wc -c < "$index" | tr -d ' ')" -ge 500 ] || fail "index.html is under 500 bytes"
grep -qF 'id="root"' "$index" || fail 'index.html has no id="root"'
grep -qF '<title>Shoonya TP Studio</title>' "$index" || fail "index.html has no Shoonya TP Studio title"
main_ref="$(grep -oE '/static/js/main\.[A-Za-z0-9._-]+\.js' "$index" | head -n 1 || true)"
[ -n "$main_ref" ] || fail "index.html does not reference /static/js/main.*"
[ -f "$build$main_ref" ] || fail "the main script named by index.html is missing"

python3 -I - "$build" <<'PY' || exit 1
import json, os, sys

build = sys.argv[1]


def fail(reason):
    print("check-build: FAILED " + reason)
    sys.exit(1)


manifest = os.path.join(build, "asset-manifest.json")
if not os.path.isfile(manifest):
    fail("asset-manifest.json is missing")
try:
    with open(manifest, encoding="utf-8") as handle:
        data = json.load(handle)
except (OSError, ValueError):
    fail("asset-manifest.json does not parse")
listed = []
if isinstance(data, dict):
    files = data.get("files")
    if isinstance(files, dict):
        listed += [v for v in files.values() if isinstance(v, str)]
    entry = data.get("entrypoints")
    if isinstance(entry, list):
        listed += [v for v in entry if isinstance(v, str)]
if not listed:
    fail("asset-manifest.json lists no files")
for item in listed:
    rel = item.lstrip("/")
    if ".." in rel.split("/") or not os.path.isfile(os.path.join(build, rel)):
        fail("a file listed in asset-manifest.json is missing")

# The files public/ ships next to the bundle, the only files a build may hold that the manifest does not list
# (plus the LICENSE.txt files webpack writes beside bundles). Add a name here when a file is added to public/.
ALLOWED_PUBLIC = {
    "index.html", "asset-manifest.json", "manifest.json", "robots.txt", "favicon.ico", "logo.svg", "logo192.png",
    "logo512.png", "ai4bharat.png", "ai4bharat1.png", "Shoonya_Logo.png",
}
listed_set = {item.lstrip("/") for item in listed}
total = 0
for root, dirs, names in os.walk(build):
    for name in dirs + names:
        if name.startswith("."):
            fail("the build contains a dot file or directory")
    for name in names:
        full = os.path.join(root, name)
        rel = os.path.relpath(full, build).replace(os.sep, "/")
        lower = name.lower()
        size = os.lstat(full).st_size
        total += size
        if lower.endswith(".map"):
            fail("the build contains a source map")
        if lower == "sw.js" or lower.startswith("service-worker"):
            fail("the build contains a service worker")
        if lower.endswith((".html", ".htm")) and rel != "index.html":
            fail("the build contains an HTML file other than index.html")
        if size > 50_000_000:
            fail("the build contains a file over 50 MB")
        if rel not in listed_set and rel not in ALLOWED_PUBLIC and not (rel.startswith("static/") and name.endswith(".LICENSE.txt")):
            fail("the build contains a file that neither the manifest nor the allow-list names")
if total < 1_000_000:
    fail("the build is under 1 MB")
if total > 200_000_000:
    fail("the build is over 200 MB")
PY

[[ "$origin" =~ ^https://[A-Za-z0-9.-]+$ ]] || fail "the API origin is not https://host"
# the origin must end where a host name ends: https://api.example.org must not be satisfied by https://api.example.org.evil
escaped="${origin//./\\.}"
grep -rqE --include='*.js' -- "${escaped}([^A-Za-z0-9.-]|\$)" "$build/static/js" || fail "the API origin does not occur in the bundle"
echo "check-build: OK"
