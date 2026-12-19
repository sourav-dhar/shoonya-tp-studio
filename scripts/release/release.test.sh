#!/usr/bin/env bash
# Tests of scripts/release/{package,sign,verify,check-build}.sh. No network, no Docker. Every case runs in a fresh
# temporary directory with throwaway ed25519 keys generated there (never a real key); bash 3.2 compatible.
#   npm run test:release
# The last line is "PASS <passed>/<total>"; the exit code is 1 when any case failed (failed cases are named above it).
# Needs bash, python3, ssh-keygen and sha256sum or shasum (all present on the CI runner and on a Mac).
# shellcheck disable=SC2030,SC2031  # env changes live in subshells on purpose
set -u

HERE="$(cd "$(dirname "$0")" && pwd)"
REL="$HERE"
ORIGIN="https://api.example.invalid"
NS="shoonya-frontend-release"
PRINCIPAL="frontend-release"
# Tags are made from the clock (two and one hours ago): sign.sh refuses a tag that is ahead of the signing machine's clock.
tag_at() { python3 -I -c 'import datetime,sys; print((datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=int(sys.argv[1]))).strftime("frontend-%Y%m%d-%H%M-") + sys.argv[2])' "$1" "$2"; }
TAG="$(tag_at 2 abc1234)"
TAG2="$(tag_at 1 def5678)"
REAL_SSH_KEYGEN="$(command -v ssh-keygen)"
BASE_TMP="$(mktemp -d)"
trap 'rm -rf "$BASE_TMP"' EXIT

PASSED=0
TOTAL=0
FAILED_NAMES=""
RC=0
OUT=""

# --- helpers -----------------------------------------------------------------------------------------------------

# run <command...>: sets RC and OUT (stdout and stderr together) without failing the case.
run() { OUT="$("$@" 2>&1)"; RC=$?; }

# chk <label> <command...>: marks the case failed (and says why) when the command exits non-zero.
chk() {
  local label="$1"
  shift
  if ! "$@" >/dev/null 2>&1; then
    echo "    not ok: $label (rc=$RC out=${OUT:0:300})"
    : > "$T/FAILED"
  fi
}

# Throwaway keys k1 and k2 plus allowed_signers files for each, in the committed format.
keys() {
  "$REAL_SSH_KEYGEN" -q -t ed25519 -N "" -f "$T/k1" </dev/null
  "$REAL_SSH_KEYGEN" -q -t ed25519 -N "" -f "$T/k2" </dev/null
  printf '%s namespaces="%s" %s\n' "$PRINCIPAL" "$NS" "$(cut -d' ' -f1,2 "$T/k1.pub")" > "$T/allowed"
  printf '%s namespaces="%s" %s\n' "$PRINCIPAL" "$NS" "$(cut -d' ' -f1,2 "$T/k2.pub")" > "$T/allowed2"
}

# A fake production build: index.html (500+ bytes) with the root element, title and main script tag, the main file
# (1.1 MB, with the API origin inside), a lazy chunk, a stylesheet and asset-manifest.json listing them.
mkbuild() {
  local d="$1" origin="${2-$ORIGIN}"
  mkdir -p "$d/static/js" "$d/static/css"
  {
    printf '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shoonya TP Studio</title></head>'
    printf '<body><div id="root" style="height: 100%%;"></div><script defer="defer" src="/static/js/main.abc1234.js"></script>'
    printf '<!-- '
    head -c 600 /dev/zero | tr '\0' x
    printf ' --></body></html>\n'
  } > "$d/index.html"
  {
    [ -n "$origin" ] && printf 'var api="%s";' "$origin"
    head -c 1100000 /dev/zero | tr '\0' a
  } > "$d/static/js/main.abc1234.js"
  printf 'var lazy=1;' > "$d/static/js/321.def5678.chunk.js"
  printf 'body{margin:0}' > "$d/static/css/main.aaa1111.css"
  cat > "$d/asset-manifest.json" <<'JSON'
{
  "files": {
    "main.js": "/static/js/main.abc1234.js",
    "main.css": "/static/css/main.aaa1111.css",
    "321.chunk.js": "/static/js/321.def5678.chunk.js",
    "index.html": "/index.html"
  },
  "entrypoints": ["static/css/main.aaa1111.css", "static/js/main.abc1234.js"]
}
JSON
}

# release <out-dir> [tag] [key-file-name]: package the case's fake build and sign it (key k1 by default).
release() {
  local out="$1" tag="${2:-$TAG}" key="${3:-k1}"
  [ -d "$T/build" ] || mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$tag" "$out" >/dev/null 2>&1 || return 1
  RELEASE_SIGNING_KEY="$(cat "$T/$key")" bash "$REL/sign.sh" "$out" "$tag" >/dev/null 2>&1
}

# manual_sign <out-dir> <key-file-name> [namespace]: what an attacker holding a key could do by hand.
manual_sign() {
  rm -f "$1/SHA256SUMS.sig"
  "$REAL_SSH_KEYGEN" -q -Y sign -f "$T/$2" -n "${3:-$NS}" "$1/SHA256SUMS" </dev/null
}

sha_of() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }

# evil_release <out-dir> <python-snippet>: an archive built by hand (the snippet receives `t`, a TarFile and `io`,
# `tarfile`), whose SHA256SUMS is correct and which is signed with the trusted key k1 by hand (a stolen key or a
# compromised builder): the verifier must still refuse the contents.
evil_release() {
  local out="$1" snippet="$2"
  mkdir -p "$out"
  python3 -I - "$out/$TAG.tar.gz" "$snippet" <<'PY'
import gzip, io, os, sys, tarfile
path, snippet = sys.argv[1], sys.argv[2]
fmt = getattr(tarfile, os.environ.get("EVIL_FORMAT", "GNU_FORMAT"))
global_pax = {"path": os.environ["EVIL_GLOBAL_PATH"]} if os.environ.get("EVIL_GLOBAL_PATH") else None
with gzip.GzipFile(path, "wb", compresslevel=9, mtime=0) as gz:
    with tarfile.open(fileobj=gz, mode="w", format=fmt, pax_headers=global_pax) as t:
        exec(snippet)
    exec(os.environ.get("EVIL_AFTER", ""))
PY
  printf '%s  %s\n' "$(sha_of "$out/$TAG.tar.gz")" "$TAG.tar.gz" > "$out/SHA256SUMS"
  manual_sign "$out" k1
}

# add_file: inside an evil_release snippet, add a regular file member with the given name and content.
PY_ADD='
def add(name, data=b"x", typ=tarfile.REGTYPE, linkname=""):
    i = tarfile.TarInfo(name)
    i.type = typ
    i.linkname = linkname
    i.mode = 0o644
    i.size = len(data) if typ == tarfile.REGTYPE else 0
    t.addfile(i, io.BytesIO(data) if typ == tarfile.REGTYPE else None)
'

# fake_ssh_keygen <mode>: a stand-in first on PATH. "nosig" exits 0 without signing; "junk" exits 0 after writing a
# junk signature file; everything that is not `-Y sign` goes to the real ssh-keygen.
fake_ssh_keygen() {
  mkdir -p "$T/fakebin"
  cat > "$T/fakebin/ssh-keygen" <<EOF
#!/bin/sh
case " \$* " in
  *" -Y sign "*)
    if [ "$1" = junk ]; then
      for last in "\$@"; do :; done
      echo junk > "\$last.sig"
    fi
    exit 0 ;;
esac
exec "$REAL_SSH_KEYGEN" "\$@"
EOF
  chmod +x "$T/fakebin/ssh-keygen"
}

# --- cases: package, sign, verify -------------------------------------------------------------------------------

case_roundtrip() {
  keys
  mkbuild "$T/build"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/out"
  chk "package exits 0" [ "$RC" -eq 0 ]
  chk "the two files exist" test -f "$T/out/$TAG.tar.gz" -a -f "$T/out/SHA256SUMS"
  RELEASE_ALLOWED_SIGNERS="$T/allowed" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "sign exits 0" [ "$RC" -eq 0 ]
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 0" [ "$RC" -eq 0 ]
  chk "verify prints verify: OK" [ "$OUT" = "verify: OK" ]
  run bash "$REL/verify.sh" "$T/out" "$T/allowed" "$TAG"
  chk "verify with the expected tag" [ "$RC" -eq 0 ]
}

case_tampered_archive() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  python3 -I - "$T/out/$TAG.tar.gz" <<'PY'
import sys
p = sys.argv[1]
b = bytearray(open(p, "rb").read())
b[len(b) // 2] ^= 1
open(p, "wb").write(bytes(b))
PY
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 1" [ "$RC" -eq 1 ]
  chk "verify says FAILED" grep -q '^verify: FAILED' <<<"$OUT"
}

case_wrong_key() {
  keys
  release "$T/out" "$TAG" k2 || { echo "    release failed"; : > "$T/FAILED"; return; }
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 1" [ "$RC" -eq 1 ]
  chk "verify says FAILED" grep -q '^verify: FAILED' <<<"$OUT"
  run bash "$REL/verify.sh" "$T/out" "$T/allowed2"
  chk "the same release verifies with the matching key (control)" [ "$RC" -eq 0 ]
}

case_edited_sums() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  printf '%s  %s\n' "$(printf x | python3 -I -c 'import hashlib,sys;print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())')" "$TAG2.tar.gz" >> "$T/out/SHA256SUMS"
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 1" [ "$RC" -eq 1 ]
  chk "verify says FAILED" grep -q '^verify: FAILED' <<<"$OUT"
}

case_other_namespace() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  manual_sign "$T/out" k1 other
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 1" [ "$RC" -eq 1 ]
  chk "verify says FAILED" grep -q '^verify: FAILED' <<<"$OUT"
}

case_archive_shape() {
  keys
  mkbuild "$T/build"
  mkdir -p "$T/build/empty-dir"
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  run python3 -I - "$T/out/$TAG.tar.gz" <<'PY'
import sys, tarfile
names = []
with tarfile.open(sys.argv[1], "r:gz") as t:
    for m in t:
        names.append(m.name)
        assert m.isreg() or m.isdir(), (m.name, m.type)
        assert m.uid == 0 and m.gid == 0 and m.uname == "" and m.gname == "", (m.name, m.uid, m.gid)
        assert m.name == "." or m.name.startswith("./"), m.name
        assert ".." not in m.name.split("/"), m.name
        assert m.mtime == 1767225600, (m.name, m.mtime)
        assert m.mode in (0o644, 0o755), (m.name, oct(m.mode))
assert names == sorted(names), "members are not sorted"
assert "./index.html" in names and "./static/js/main.abc1234.js" in names and "./empty-dir" in names, names
PY
  chk "only ./ paths, files and directories, owner 0, fixed mtime and modes, sorted" [ "$RC" -eq 0 ]
  chk "GNU tar reads it" tar -tzf "$T/out/$TAG.tar.gz"
}

case_reproducible() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/o1" >/dev/null 2>&1
  sleep 2 # a gzip header that carried the time would differ now
  # same content, another path, another creation order and other mtimes and file modes
  mkdir -p "$T/copy"
  (cd "$T/build" && find . -type f | sort -r | while read -r f; do mkdir -p "$T/copy/$(dirname "$f")"; cp "$f" "$T/copy/$f"; done)
  touch -t 202001010000 "$T/copy/index.html"
  chmod 600 "$T/copy/index.html"
  bash "$REL/package.sh" "$T/copy" "$TAG" "$T/o2" >/dev/null 2>&1
  chk "both packages exist" test -f "$T/o1/$TAG.tar.gz" -a -f "$T/o2/$TAG.tar.gz"
  chk "the archives have the same sha256" [ "$(sha_of "$T/o1/$TAG.tar.gz")" = "$(sha_of "$T/o2/$TAG.tar.gz")" ]
  chk "the checksum files are identical" cmp -s "$T/o1/SHA256SUMS" "$T/o2/SHA256SUMS"
}

case_stale_sig_replaced() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  echo "junk from an earlier run" > "$T/out/SHA256SUMS.sig"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "sign exits 0" [ "$RC" -eq 0 ]
  chk "the junk signature is gone" bash -c "! grep -q junk '$T/out/SHA256SUMS.sig'"
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify passes" [ "$RC" -eq 0 ]
}

case_sign_empty_key() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  RELEASE_SIGNING_KEY="" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "empty key: exit 2" [ "$RC" -eq 2 ]
  chk "empty key: no signature" test ! -e "$T/out/SHA256SUMS.sig"
  (unset RELEASE_SIGNING_KEY; run bash "$REL/sign.sh" "$T/out" "$TAG"; [ "$RC" -eq 2 ] && [ ! -e "$T/out/SHA256SUMS.sig" ]) || { echo "    not ok: unset key"; : > "$T/FAILED"; }
}

case_sign_refuses_layout() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/nope" "$TAG"
  chk "a missing out dir: exit 2" [ "$RC" -eq 2 ]
  cp "$T/out/$TAG.tar.gz" "$T/out/$TAG2.tar.gz"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "two archives: exit 2" [ "$RC" -eq 2 ]
  rm "$T/out/$TAG2.tar.gz"
  echo x > "$T/out/x.txt"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "an extra file: exit 2" [ "$RC" -eq 2 ]
  chk "an extra file: no signature" test ! -e "$T/out/SHA256SUMS.sig"
  rm "$T/out/x.txt"
  mv "$T/out/$TAG.tar.gz" "$T/out/frontend-latest.tar.gz"
  printf '%s  %s\n' "$(sha_of "$T/out/frontend-latest.tar.gz")" "frontend-latest.tar.gz" > "$T/out/SHA256SUMS"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "a bad tag: exit 2" [ "$RC" -eq 2 ]
  chk "a bad tag: no signature" test ! -e "$T/out/SHA256SUMS.sig"
  mv "$T/out/frontend-latest.tar.gz" "$T/out/$TAG.tar.gz"
  printf '%s  %s\n' "$(sha_of "$T/out/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/out/SHA256SUMS"
  ln -s "$T/k1" "$T/out/SHA256SUMS.sig"
  # a symbolic link in the place of the signature is replaced, never followed (the key file stays intact)
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "a symlink as .sig: the key file is untouched" grep -q 'BEGIN OPENSSH PRIVATE KEY' "$T/k1"
  chk "a symlink as .sig: replaced by a real signature" bash -c "[ ! -L '$T/out/SHA256SUMS.sig' ] && grep -q 'BEGIN SSH SIGNATURE' '$T/out/SHA256SUMS.sig'"
  # a symbolic link as the archive is refused
  rm -f "$T/out/SHA256SUMS.sig"
  mv "$T/out/$TAG.tar.gz" "$T/real.tar.gz"
  ln -s "$T/real.tar.gz" "$T/out/$TAG.tar.gz"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "a symlink as the archive: exit 2" [ "$RC" -eq 2 ]
}

case_sign_sums_mismatch() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  printf '%s  %s\n' "$(printf evil | python3 -I -c 'import hashlib,sys;print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())')" "$TAG.tar.gz" > "$T/out/SHA256SUMS"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "exit 2" [ "$RC" -eq 2 ]
  chk "no signature" test ! -e "$T/out/SHA256SUMS.sig"
  # a SHA256SUMS naming another tag's archive is refused as well
  printf '%s  %s\n' "$(sha_of "$T/out/$TAG.tar.gz")" "$TAG2.tar.gz" > "$T/out/SHA256SUMS"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "another name: exit 2" [ "$RC" -eq 2 ]
  chk "another name: no signature" test ! -e "$T/out/SHA256SUMS.sig"
}

case_key_not_on_disk() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  local mid
  mid="$(grep -v -- '-----' "$T/k1" | sed -n 3p)"
  chk "the probe line is long enough to be unique" [ "${#mid}" -ge 40 ]
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "sign exits 0" [ "$RC" -eq 0 ]
  chk "the key is not in sign's output" bash -c "! grep -qF -- '$mid' <<<\"\$1\"" _ "$OUT"
  chk "the key is not in the out dir" bash -c "! grep -rqF -- '$mid' '$T/out'"
  chk "the temporary directory holds nothing" bash -c "[ -z \"\$(ls -A '$T/tmp')\" ]"
  # the same after a failing run (the signature step is replaced by one that signs nothing)
  fake_ssh_keygen junk
  PATH="$T/fakebin:$PATH" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "a failing run exits non-zero" [ "$RC" -ne 0 ]
  chk "the key is not in the failing run's output" bash -c "! grep -qF -- '$mid' <<<\"\$1\"" _ "$OUT"
  chk "the temporary directory is empty after a failing run" bash -c "[ -z \"\$(ls -A '$T/tmp')\" ]"
  # tracing is off even when the caller turned it on (a trace would print the key)
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash -x "$REL/sign.sh" "$T/out" "$TAG"
  chk "bash -x does not leak the key" bash -c "! grep -qF -- '$mid' <<<\"\$1\"" _ "$OUT"
}

case_sign_nosig() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  fake_ssh_keygen nosig
  PATH="$T/fakebin:$PATH" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "ssh-keygen exits 0 without signing: sign fails" [ "$RC" -ne 0 ]
  chk "no signature left" test ! -e "$T/out/SHA256SUMS.sig"
  fake_ssh_keygen junk
  PATH="$T/fakebin:$PATH" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "ssh-keygen exits 0 with a junk signature: sign fails" [ "$RC" -ne 0 ]
  chk "no junk signature left" test ! -e "$T/out/SHA256SUMS.sig"
}

case_sign_stale_committed_key() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  # the secret holds k1 but the committed allowed_signers lists only k2 (a rotated secret, a stale public key)
  RELEASE_ALLOWED_SIGNERS="$T/allowed2" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "exit non-zero" [ "$RC" -ne 0 ]
  chk "no signature left" test ! -e "$T/out/SHA256SUMS.sig"
  RELEASE_ALLOWED_SIGNERS="$T/allowed" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "control: the listed key signs" [ "$RC" -eq 0 ]
}

case_sign_bad_key_text() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  RELEASE_SIGNING_KEY="not a key" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "garbage key: exit non-zero" [ "$RC" -ne 0 ]
  chk "garbage key: no signature" test ! -e "$T/out/SHA256SUMS.sig"
}

case_package_refusals() {
  keys
  mkbuild "$T/build"
  run bash "$REL/package.sh" "$T/build" "frontend-latest" "$T/o"
  chk "a bad tag: exit 2" [ "$RC" -eq 2 ]
  run bash "$REL/package.sh" "$T/nope" "$TAG" "$T/o"
  chk "a missing build dir: exit 2" [ "$RC" -eq 2 ]
  run bash "$REL/package.sh" "$T/build" "$TAG"
  chk "missing arguments: exit 2" [ "$RC" -eq 2 ]
  ln -s /etc/hosts "$T/build/static/evil-link"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a symlink in the build: exit 2" [ "$RC" -eq 2 ]
  chk "a symlink in the build: no archive" test ! -e "$T/o/$TAG.tar.gz"
  rm "$T/build/static/evil-link"
  mkfifo "$T/build/static/fifo"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a special file in the build: exit 2" [ "$RC" -eq 2 ]
  rm "$T/build/static/fifo"
  mkdir -p "$T/elsewhere"
  ln -s "$T/elsewhere" "$T/build/static/dirlink"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a symlink to a directory in the build: exit 2" [ "$RC" -eq 2 ]
  rm "$T/build/static/dirlink"
  mv "$T/build/index.html" "$T/index.html.away"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a build without index.html: exit 1" [ "$RC" -eq 1 ]
  chk "a build without index.html: no archive left" test ! -e "$T/o/$TAG.tar.gz"
  mv "$T/index.html.away" "$T/build/index.html"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "control: the clean build packages" [ "$RC" -eq 0 ]
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a second package into the same dir replaces the first (exit 0)" [ "$RC" -eq 0 ]
  # a symbolic link left in the out dir is replaced, never written through
  rm -rf "$T/o"
  mkdir -p "$T/o"
  echo precious > "$T/victim1"
  echo precious > "$T/victim2"
  ln -s "$T/victim1" "$T/o/$TAG.tar.gz"
  ln -s "$T/victim2" "$T/o/SHA256SUMS"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "symlinks in the out dir: exit 0" [ "$RC" -eq 0 ]
  chk "symlinks in the out dir: the targets are untouched" bash -c "[ \"\$(cat '$T/victim1')\" = precious ] && [ \"\$(cat '$T/victim2')\" = precious ]"
  chk "symlinks in the out dir: replaced by regular files" bash -c "[ ! -L '$T/o/$TAG.tar.gz' ] && [ ! -L '$T/o/SHA256SUMS' ]"
}

case_replay() {
  keys
  mkbuild "$T/build"
  release "$T/old" "$TAG" || { echo "    release failed"; : > "$T/FAILED"; return; }
  printf 'a newer, different bundle' > "$T/build/static/js/new.js"
  release "$T/new" "$TAG2" || { echo "    release failed"; : > "$T/FAILED"; return; }
  run bash "$REL/verify.sh" "$T/new" "$T/allowed" "$TAG2"
  chk "control: the new release verifies as the new tag" [ "$RC" -eq 0 ]
  # 1. the old, genuinely signed checksum file and signature next to the new archive
  mkdir -p "$T/r1"
  cp "$T/new/$TAG2.tar.gz" "$T/r1/"
  cp "$T/old/SHA256SUMS" "$T/old/SHA256SUMS.sig" "$T/r1/"
  run bash "$REL/verify.sh" "$T/r1" "$T/allowed"
  chk "old signed sums with the new archive: refused" [ "$RC" -eq 1 ]
  # 2. the new archive renamed to the old name under the old signed sums
  mkdir -p "$T/r2"
  cp "$T/new/$TAG2.tar.gz" "$T/r2/$TAG.tar.gz"
  cp "$T/old/SHA256SUMS" "$T/old/SHA256SUMS.sig" "$T/r2/"
  run bash "$REL/verify.sh" "$T/r2" "$T/allowed"
  chk "old signed sums with another archive under the old name: refused" [ "$RC" -eq 1 ]
  # 2b. the old archive, byte for byte, renamed to the new tag under the old signed sums and signature
  mkdir -p "$T/r3"
  cp "$T/old/$TAG.tar.gz" "$T/r3/$TAG2.tar.gz"
  cp "$T/old/SHA256SUMS" "$T/old/SHA256SUMS.sig" "$T/r3/"
  run bash "$REL/verify.sh" "$T/r3" "$T/allowed"
  chk "the old archive renamed to a new tag: refused" [ "$RC" -eq 1 ]
  # 3. the whole old release presented where the new one was expected
  run bash "$REL/verify.sh" "$T/old" "$T/allowed" "$TAG2"
  chk "a complete old release when the new tag is expected: refused" [ "$RC" -eq 1 ]
  run bash "$REL/verify.sh" "$T/old" "$T/allowed" "$TAG"
  chk "control: the old release as its own tag" [ "$RC" -eq 0 ]
  run bash "$REL/verify.sh" "$T/old" "$T/allowed" "frontend-latest"
  chk "a malformed expected tag: exit 2" [ "$RC" -eq 2 ]
}

case_verify_layout() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  cp -R "$T/out" "$T/a"
  rm "$T/a/SHA256SUMS.sig"
  run bash "$REL/verify.sh" "$T/a" "$T/allowed"
  chk "no signature file: refused" [ "$RC" -eq 1 ]
  : > "$T/a/SHA256SUMS.sig"
  run bash "$REL/verify.sh" "$T/a" "$T/allowed"
  chk "an empty signature file: refused" [ "$RC" -eq 1 ]
  cp -R "$T/out" "$T/b"
  echo "not part of the release" > "$T/b/install.sh"
  run bash "$REL/verify.sh" "$T/b" "$T/allowed"
  chk "an extra unsigned file: refused" [ "$RC" -eq 1 ]
  cp -R "$T/out" "$T/c"
  rm "$T/c/$TAG.tar.gz"
  run bash "$REL/verify.sh" "$T/c" "$T/allowed"
  chk "the named archive is missing: refused" [ "$RC" -eq 1 ]
  cp -R "$T/out" "$T/d"
  mv "$T/d/$TAG.tar.gz" "$T/real.tgz"
  ln -s "$T/real.tgz" "$T/d/$TAG.tar.gz"
  run bash "$REL/verify.sh" "$T/d" "$T/allowed"
  chk "a symlink as the archive: refused" [ "$RC" -eq 1 ]
  cp -R "$T/out" "$T/e"
  cp "$T/out/$TAG.tar.gz" "$T/e/$TAG2.tar.gz"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "two archives: refused" [ "$RC" -eq 1 ]
  run bash "$REL/verify.sh" "$T/out" "$T/nope"
  chk "a missing allowed_signers file: refused" [ "$RC" -ne 0 ]
  printf '# only a comment\n' > "$T/empty-allowed"
  run bash "$REL/verify.sh" "$T/out" "$T/empty-allowed"
  chk "an allowed_signers file with no key (the committed placeholder): refused" [ "$RC" -eq 1 ]
  run bash "$REL/verify.sh" "$T/out"
  chk "missing arguments: exit 2" [ "$RC" -eq 2 ]
}

case_verify_sums_format() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  local sum
  sum="$(sha_of "$T/out/$TAG.tar.gz")"
  try() { # <label> <content of SHA256SUMS>: re-signed by the trusted key; verify must refuse
    printf '%b' "$2" > "$T/out/SHA256SUMS"
    manual_sign "$T/out" k1
    run bash "$REL/verify.sh" "$T/out" "$T/allowed"
    chk "$1" [ "$RC" -eq 1 ]
  }
  try "two lines" "$sum  $TAG.tar.gz\n$sum  $TAG.tar.gz\n"
  try "a ./ prefix in the name" "$sum  ./$TAG.tar.gz\n"
  try "a directory in the name" "$sum  ../$TAG.tar.gz\n"
  try "an upper-case digest" "$(printf '%s' "$sum" | tr a-f A-F)  $TAG.tar.gz\n"
  try "a single-space separator" "$sum $TAG.tar.gz\n"
  try "a binary-mode marker" "$sum *$TAG.tar.gz\n"
  try "a short digest" "${sum:0:63}  $TAG.tar.gz\n"
  try "a bad tag in the name" "$sum  frontend-latest.tar.gz\n"
  try "a CRLF line ending" "$sum  $TAG.tar.gz\r\n"
  try "an empty file" ""
  printf '%b' "$sum  $TAG.tar.gz\n" > "$T/out/SHA256SUMS"
  manual_sign "$T/out" k1
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "control: the well-formed line verifies" [ "$RC" -eq 0 ]
}

case_verify_archive_members() {
  keys
  try() { # <label> <snippet that adds members>
    rm -rf "$T/e"
    evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')
$2"
    run bash "$REL/verify.sh" "$T/e" "$T/allowed"
    chk "$1" [ "$RC" -eq 1 ]
    chk "$1 (says so)" grep -q '^verify: FAILED' <<<"$OUT"
  }
  try "a path-traversal member (../)" 'add("./ok.txt"); add("../evil.txt")'
  try "a path-traversal member inside a path" 'add("./a/../../evil.txt")'
  try "an absolute path" 'add("/etc/evil.txt")'
  try "a member that does not start with ./" 'add("index.html")'
  try "a symlink member" 'add("./link", typ=tarfile.SYMTYPE, linkname="/etc/passwd")'
  try "a hard link member" 'add("./a.txt"); add("./b.txt", typ=tarfile.LNKTYPE, linkname="./a.txt")'
  try "a device member" 'add("./dev", typ=tarfile.CHRTYPE)'
  try "a fifo member" 'add("./fifo", typ=tarfile.FIFOTYPE)'
  try "a backslash in a name" 'add("./a\\b.txt")'
  try "a member owned by another user" 'i = tarfile.TarInfo("./owned.txt"); i.uid = 1000; t.addfile(i, None)'
  try "a setuid mode" 'i = tarfile.TarInfo("./suid"); i.mode = 0o4755; t.addfile(i, None)'
  try "a file used as a directory" 'add("./a"); add("./a/b")'
  try "a duplicate member" 'add("./dup.txt"); add("./dup.txt")'
  try "a member with a bad setgid mode" 'i = tarfile.TarInfo("./sgid"); i.mode = 0o2755; t.addfile(i, None)'
  try "a group-writable mode" 'i = tarfile.TarInfo("./gw"); i.mode = 0o664; t.addfile(i, None)'
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./other.txt')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "an archive without ./index.html" [ "$RC" -eq 1 ]
  # the control: a clean hand-made archive passes, so the refusals above are about the member
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "control: a clean hand-made archive verifies" [ "$RC" -eq 0 ]
}

case_verify_not_a_tar() {
  keys
  rm -rf "$T/e"
  mkdir -p "$T/e"
  echo "this is not gzip" > "$T/e/$TAG.tar.gz"
  printf '%s  %s\n' "$(sha_of "$T/e/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/e/SHA256SUMS"
  manual_sign "$T/e" k1
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a file that is not a gzip tar: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  mkdir -p "$T/e"
  python3 -I -c "import gzip,sys; gzip.GzipFile(sys.argv[1],'wb',mtime=0).write(b'x'*5000)" "$T/e/$TAG.tar.gz"
  printf '%s  %s\n' "$(sha_of "$T/e/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/e/SHA256SUMS"
  manual_sign "$T/e" k1
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a gzip that is not a tar: refused" [ "$RC" -eq 1 ]
}

case_verify_size_limits() {
  keys
  # a small bundle packaged normally, then limits lowered through the environment to cross them with small files
  mkbuild "$T/build"
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  RELEASE_MAX_UNPACKED_BYTES=1000000 run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "unpacked size over the limit (zip bomb): refused" [ "$RC" -eq 1 ]
  chk "unpacked size: the reason names the limit" grep -qi 'unpacked' <<<"$OUT"
  RELEASE_MAX_ARCHIVE_BYTES=1000 run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "archive size over the limit: refused" [ "$RC" -eq 1 ]
  RELEASE_MAX_MEMBERS=3 run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "member count over the limit: refused" [ "$RC" -eq 1 ]
  RELEASE_MAX_UNPACKED_BYTES=100000000 RELEASE_MAX_ARCHIVE_BYTES=100000000 RELEASE_MAX_MEMBERS=100 run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "control: limits above the bundle pass" [ "$RC" -eq 0 ]
  # a real bomb: 60 MB of zeros that compress to a few KB, with the default limit lowered to 20 MB; the verifier
  # must stop counting at the limit, not unpack everything
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./big.bin', b'\\0' * 60000000)"
  RELEASE_MAX_UNPACKED_BYTES=20000000 run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a compressed bomb: refused" [ "$RC" -eq 1 ]
  # sign refuses it as well, before signing
  mkdir -p "$T/f"
  cp "$T/e/$TAG.tar.gz" "$T/f/"
  printf '%s  %s\n' "$(sha_of "$T/f/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/f/SHA256SUMS"
  RELEASE_MAX_UNPACKED_BYTES=20000000 RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/f" "$TAG"
  chk "sign refuses the bomb: exit 2" [ "$RC" -eq 2 ]
  chk "sign refuses the bomb: no signature" test ! -e "$T/f/SHA256SUMS.sig"
}

case_sign_refuses_unsafe_archive() {
  keys
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./ok.txt'); add('../evil.txt')"
  rm -f "$T/e/SHA256SUMS.sig"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/e" "$TAG"
  chk "a path-traversal member: sign exits 2" [ "$RC" -eq 2 ]
  chk "a path-traversal member: no signature" test ! -e "$T/e/SHA256SUMS.sig"
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./link', typ=tarfile.SYMTYPE, linkname='/etc/passwd')"
  rm -f "$T/e/SHA256SUMS.sig"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/e" "$TAG"
  chk "a symlink member: sign exits 2" [ "$RC" -eq 2 ]
}

case_verify_parser_differentials() {
  keys
  local index="add('./index.html', b'<html></html>')"
  rm -rf "$T/e"
  # a global PAX header: tarfile applies its path to later members, bsdtar and GNU tar do not
  EVIL_FORMAT=PAX_FORMAT EVIL_GLOBAL_PATH="./index.html" evil_release "$T/e" "$PY_ADD
add('./../../evil')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a global PAX path header: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  EVIL_FORMAT=PAX_FORMAT evil_release "$T/e" "$PY_ADD
$index
i = tarfile.TarInfo('./harmless.txt'); i.pax_headers = {'path': './../../evil'}; t.addfile(i, None)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a per-member PAX path header: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  EVIL_FORMAT=PAX_FORMAT evil_release "$T/e" "$PY_ADD
$index
i = tarfile.TarInfo('./sparse.bin'); i.pax_headers = {'GNU.sparse.realsize': '10000000000000'}; t.addfile(i, None)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a PAX sparse record: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index
i = tarfile.TarInfo('./o.txt'); i.uname = 'www-data'; t.addfile(i, None)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "an owner name other than root: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index
i = tarfile.TarInfo('.'); t.addfile(i, None)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "the root entry as a file: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index
for n in range(2):
    i = tarfile.TarInfo('.'); i.type = tarfile.DIRTYPE; i.mode = 0o755; t.addfile(i)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "the root entry twice: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index
add('./a/b'); add('./a')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a file that replaces an implicit directory: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  EVIL_AFTER='gz.write(b"x" * 600)' evil_release "$T/e" "$PY_ADD
$index"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "data after the tar end marker: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index"
  python3 -I - "$T/e/$TAG.tar.gz" <<'PY'
import gzip, io, sys, tarfile
p = sys.argv[1]
buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode="w") as t:
    i = tarfile.TarInfo("./../../evil"); i.size = 1; t.addfile(i, io.BytesIO(b"x"))
with open(p, "ab") as f:
    f.write(gzip.compress(buf.getvalue()))
PY
  resign_current
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a second gzip member: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index"
  printf 'trailing garbage' >> "$T/e/$TAG.tar.gz"
  resign_current
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "trailing garbage after the gzip stream: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index"
  python3 -I -c "import sys; b = open(sys.argv[1], 'rb').read(); open(sys.argv[1], 'wb').write(b[:-4])" "$T/e/$TAG.tar.gz"
  resign_current
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a gzip stream with its length trailer cut off: refused" [ "$RC" -eq 1 ]
}

# resign_current: after a hand edit of $T/e's archive, write its SHA256SUMS and sign it with the trusted key.
resign_current() {
  printf '%s  %s\n' "$(sha_of "$T/e/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/e/SHA256SUMS"
  manual_sign "$T/e" k1
}

case_limits_only_lower() {
  keys
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')
for n in range(20001):
    add('./f%d' % n, b'')"
  RELEASE_MAX_MEMBERS=99999999 run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "an environment value cannot raise the member limit: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')"
  RELEASE_MAX_MEMBERS="²" run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a non-ASCII digit in a limit is ignored, not a crash: verifies" [ "$RC" -eq 0 ]
}

case_sign_sig_directory() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  mkdir "$T/out/SHA256SUMS.sig"
  touch "$T/out/SHA256SUMS.sig/x"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "a directory named SHA256SUMS.sig: exit 2" [ "$RC" -eq 2 ]
  chk "a reason is printed" grep -q 'old signature' <<<"$OUT"
}

case_sign_key_not_inherited() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  # a stand-in python3 that records whether the signing key is in its environment
  mkdir -p "$T/fakebin"
  local real_py
  real_py="$(command -v python3)"
  printf '#!/bin/sh\n[ -z "${RELEASE_SIGNING_KEY:-}" ] || echo inherited >> "%s/inherited"\nexec "%s" "$@"\n' "$T" "$real_py" > "$T/fakebin/python3"
  chmod +x "$T/fakebin/python3"
  PATH="$T/fakebin:$PATH" RELEASE_ALLOWED_SIGNERS="$T/allowed" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "sign exits 0" [ "$RC" -eq 0 ]
  chk "the nested verify and inspect do not inherit the key" test ! -e "$T/inherited"
}

# --- cases: check-build -----------------------------------------------------------------------------------------

case_check_build_ok() {
  mkbuild "$T/build"
  run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "prints check-build: OK" [ "$OUT" = "check-build: OK" ]
}

case_check_build_refusals() {
  # each sub-check starts from a good build and breaks exactly one thing
  one() { # <label> <break-command> [origin]
    rm -rf "$T/build"
    mkbuild "$T/build"
    (cd "$T/build" && eval "$2")
    run bash "$REL/check-build.sh" "$T/build" "${3-$ORIGIN}"
    chk "$1: exit 1" [ "$RC" -eq 1 ]
    chk "$1: says FAILED" grep -q '^check-build: FAILED' <<<"$OUT"
  }
  one "no root marker" "sed 's/id=\"root\"/id=\"app\"/' index.html > i && mv i index.html"
  one "no title" "sed 's/<title>Shoonya TP Studio<\\/title>/<title>x<\\/title>/' index.html > i && mv i index.html"
  one "no main script tag" "sed 's/main\\./other./' index.html > i && mv i index.html"
  one "main script file missing" "rm static/js/main.abc1234.js"
  one "index.html under 500 bytes" "printf '<title>Shoonya TP Studio</title><div id=\"root\"></div><script src=\"/static/js/main.abc1234.js\"></script>' > index.html"
  one "no index.html" "rm index.html"
  one "no asset manifest" "rm asset-manifest.json"
  one "an unparsable asset manifest" "echo '{not json' > asset-manifest.json"
  one "a manifest entry that does not exist" "rm static/css/main.aaa1111.css"
  one "an empty manifest" "echo '{\"files\": {}}' > asset-manifest.json"
  one "a manifest path that climbs out of the build" "echo x > ../outside.txt && echo '{\"files\": {\"x\": \"/../outside.txt\"}}' > asset-manifest.json"
  one "a source map" "echo '{}' > static/js/main.abc1234.js.map"
  one "a source map in a sub-directory" "mkdir -p static/media && echo '{}' > static/media/a.css.map"
  one "the API origin is missing from the bundle" "true" "https://other.example.invalid"
  one "an http:// origin" "true" "http://api.example.invalid"
  one "an empty origin" "true" ""
  one "an origin with a path" "true" "https://api.example.invalid/v1"
  one "an origin with a port" "true" "https://api.example.invalid:8443"
  one "an origin that is only the start of another host name" "sed 's#https://api.example.invalid#https://api.example.invalid.evil.example#' static/js/main.abc1234.js > m && mv m static/js/main.abc1234.js"
  one "an origin with a space" "true" "https://api.example .invalid"
  one "total size under 1 MB" "printf 'var api=\"$ORIGIN\";' > static/js/main.abc1234.js"
  one "total size over 200 MB" "head -c 205000000 /dev/zero > static/blob.bin"
  # a build whose bundle talks to localhost is refused: the origin is not in it
  rm -rf "$T/build"
  mkbuild "$T/build" "http://localhost:8000"
  run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
  chk "a bundle that fell back to localhost: exit 1" [ "$RC" -eq 1 ]
  run bash "$REL/check-build.sh" "$T/nope" "$ORIGIN"
  chk "a missing build dir: exit 1" [ "$RC" -eq 1 ]
  run bash "$REL/check-build.sh"
  chk "missing arguments: exit 2" [ "$RC" -eq 2 ]
}

case_check_build_silent() {
  mkbuild "$T/build"
  run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
  chk "a success never prints the origin" bash -c "! grep -qF -- 'api.example' <<<\"\$1\"" _ "$OUT"
  rm "$T/build/static/js/321.def5678.chunk.js"
  run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
  chk "a failure never prints the origin" bash -c "! grep -qF -- 'api.example' <<<\"\$1\"" _ "$OUT"
  run bash "$REL/check-build.sh" "$T/build" "http://api.example.invalid"
  chk "a refused origin is not echoed" bash -c "! grep -qF -- 'api.example' <<<\"\$1\"" _ "$OUT"
}

# --- cases: hand-made tar headers (parsers that disagree), path and count limits, vendored copy, tag binding --------

# craft <kind> <out.tar.gz>: an archive whose every byte is written here, so that header fields can be made
# non-canonical in ways Python's tarfile accepts and other extractors read differently. "ok-*" kinds are legitimate
# (the controls: the strict inspection must not refuse what `pack` and GNU tar write).
craft() {
  python3 -I - "$1" "$2" <<'PY'
import gzip, sys

kind, out = sys.argv[1], sys.argv[2]
MT = 1767225600


def fix(b):
    b = bytearray(b)
    b[148:156] = b"        "
    b[148:156] = ("%06o\0 " % sum(b)).encode()
    return bytes(b)


def setf(h, a, z, val):
    b = bytearray(h)
    b[a:z] = val.ljust(z - a, b"\0")
    return fix(b)


def hdr(name, size=0, typ=b"0", mode=0o644, linkname=b"", prefix=b"", magic=b"ustar  \0"):
    b = bytearray(512)
    n = name if isinstance(name, bytes) else name.encode()
    b[0:len(n[:100])] = n[:100]
    b[100:108] = ("%07o\0" % mode).encode()
    b[108:116] = b"0000000\0"
    b[116:124] = b"0000000\0"
    b[124:136] = ("%011o\0" % size).encode()
    b[136:148] = ("%011o\0" % MT).encode()
    b[156:157] = typ
    b[157:157 + len(linkname)] = linkname
    b[257:265] = magic
    b[345:345 + len(prefix)] = prefix
    return fix(b)


def pad(d):
    return d + b"\0" * ((-len(d)) % 512)


def member(name, data=b"", **kw):
    return hdr(name, len(data), **kw) + pad(data)


def long_member(name, data=b""):
    """A GNU long-name record (type L), then the member, as GNU tar and tarfile write them."""
    n = name.encode() + b"\0"
    return hdr(b"././@LongLink", len(n), typ=b"L") + pad(n) + hdr(name.encode()[:100], len(data)) + pad(data)


END = b"\0" * 1024
BODY = b"<html>" + b"x" * 600 + b"</html>"
IDX = member("./index.html", BODY)
hidden = member("./static", typ=b"2", linkname=b"/tmp/x") + member("./static/pwn.js", b"alert(1)")
o = "%o" % len(hidden)

K = {
    "ok-canonical": IDX + member("./static", typ=b"5", mode=0o755) + member("./static/a.js", b"abc") + END,
    "ok-long-names": IDX + long_member("./" + "a" * 255) + long_member("./" + "/".join(["b" * 200] * 4) + "/c.js") + END,
    # one extractor reads the 11-byte size field as octal digits only, the other (tarfile) accepts 0o, +, _, blanks
    "size-0o": IDX + setf(hdr("./x.js", 0), 124, 136, b"0o" + o.encode()) + hidden + END,
    "size-plus": IDX + setf(hdr("./x.js", 0), 124, 136, b"+" + o.encode()) + hidden + END,
    "size-underscore": IDX + setf(hdr("./x.js", 0), 124, 136, (o[:1] + "_" + o[1:]).encode()) + hidden + END,
    "size-tab": IDX + setf(hdr("./x.js", 0), 124, 136, b"\t" + o.encode()) + hidden + END,
    "size-blank": IDX + setf(hdr("./x.js", 0), 124, 136, b" " * 11) + END,
    "mode-0o": IDX + setf(hdr("./m.js", 3), 100, 108, b"0o644") + pad(b"abc") + END,
    "dir-with-size": IDX + setf(hdr("./d", 0, typ=b"5", mode=0o755), 124, 136, b"%011o" % 512) + hidden + END,
    "areg-type": IDX + member("./areg.js", b"abc", typ=b"\0") + END,
    "regular-with-linkname": IDX + member("./l.js", b"abc", linkname=b"/etc/passwd") + END,
    "checksum-spaces": IDX + (lambda h: h[:148] + (b"%6o\0 " % sum(h[:148] + b" " * 8 + h[156:])) + h[156:])(member("./cs.js", b"x")[:512]) + pad(b"x") + END,
    # the prefix field is read by tarfile and ignored by other extractors (and the other way round): index.html is
    # "./shadow/index.html" for one and "index.html" for the other
    "prefix-gnu-magic": IDX + member("b", b"x", prefix=b"./a") + END,
    "prefix-dot-gnu": IDX + member("index.js", b"x", prefix=b".") + END,
    "prefix-shadow-index": IDX + member("index.html", b"<script>EVIL</script>", prefix=b"./shadow") + END,
    "posix-magic-prefix": IDX + member("b.js", b"x", prefix=b"./a", magic=b"ustar\x0000") + END,
    "posix-magic": IDX + member("./p.js", b"x", magic=b"ustar\x0000") + END,
    "dir-with-benign-data": IDX + setf(hdr("./d", 0, typ=b"5", mode=0o755), 124, 136, b"%011o" % 1024) + member("./pwn.js", b"x") + END,
    "lone-zero-block": IDX + b"\0" * 512 + member("./late.js", b"x") + END,
    "non-utf8-name": IDX + member(b"./\xff\xfe.js", b"x") + END,
}
b2 = bytearray(hdr("./big.js", 0))
b2[124:136] = b"\x80" + (10).to_bytes(11, "big")
K["base256-size"] = IDX + fix(b2) + b"x" * 10 + b"\0" * 502 + END
K["comp-300"] = IDX + long_member("./" + "c" * 300) + END
K["path-1100"] = IDX + long_member("./" + "/".join(["p" * 200] * 5 + ["q" * 90]) + "/e.js") + END
K["path-6000"] = IDX + long_member("./" + "/".join(["d" * 100] * 59) + "/e.js") + END
open(out, "wb").write(gzip.compress(K[kind], mtime=0))
PY
}

# raw_release <out-dir> <kind>: a crafted archive with a correct SHA256SUMS, signed by hand with the trusted key.
raw_release() {
  mkdir -p "$1"
  craft "$2" "$1/$TAG.tar.gz"
  printf '%s  %s\n' "$(sha_of "$1/$TAG.tar.gz")" "$TAG.tar.gz" > "$1/SHA256SUMS"
  manual_sign "$1" k1
}

case_header_controls() {
  keys
  for kind in ok-canonical ok-long-names; do
    rm -rf "$T/e"
    raw_release "$T/e" "$kind"
    run bash "$REL/verify.sh" "$T/e" "$T/allowed"
    chk "control $kind verifies" [ "$RC" -eq 0 ]
  done
  # what `pack` writes verifies too (every case above of the round trip does), including a 255-byte component
  mkbuild "$T/build"
  mkdir -p "$T/build/static/media"
  : > "$T/build/static/media/$(python3 -I -c 'print("m" * 251 + ".png")')"
  release "$T/out"
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "a packed build with a 255-byte file name verifies" [ "$RC" -eq 0 ]
}

case_header_differentials() {
  keys
  for kind in size-0o size-plus size-underscore size-tab size-blank mode-0o dir-with-size areg-type regular-with-linkname \
    checksum-spaces prefix-gnu-magic prefix-dot-gnu prefix-shadow-index posix-magic-prefix base256-size non-utf8-name posix-magic dir-with-benign-data lone-zero-block; do
    rm -rf "$T/e"
    raw_release "$T/e" "$kind"
    run bash "$REL/verify.sh" "$T/e" "$T/allowed"
    chk "$kind: refused" [ "$RC" -eq 1 ]
    chk "$kind: says FAILED" grep -q '^verify: FAILED' <<<"$OUT"
  done
}

case_path_limits() {
  keys
  for kind in comp-300 path-1100 path-6000; do
    rm -rf "$T/e"
    raw_release "$T/e" "$kind"
    run bash "$REL/verify.sh" "$T/e" "$T/allowed"
    chk "$kind: refused" [ "$RC" -eq 1 ]
  done
}

case_default_limits_match_puller() {
  keys
  # 5000 members and 200 MB unpacked are the puller's numbers (P-113): 5001 members are refused with no environment
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')
for n in range(5000):
    add('./f%d' % n, b'')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "5001 members (default limit 5000): refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')
for n in range(4999):
    add('./f%d' % n, b'')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "5000 members: verifies" [ "$RC" -eq 0 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')
add('./big.bin', b'\\0' * 201000000)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "201 MB unpacked (default limit 200 MB): refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')
add('./big.bin', b'\\0' * 199000000)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "199 MB unpacked: verifies" [ "$RC" -eq 0 ]
}

case_vendored_copy_pinned() {
  # archive.py is vendored byte for byte by the backend repository's puller; the hash below is recorded in
  # docs/handoff/vendored-copies.md, and the backend's tests pin the same value, so drift fails CI on both sides.
  local doc="$HERE/../../docs/handoff/vendored-copies.md" want
  want="$(sha_of "$HERE/archive.py")"
  chk "docs/handoff/vendored-copies.md records the sha256 of archive.py ($want)" grep -q -- "$want" "$doc"
  chk "archive.py imports nothing from this repository" bash -c "! grep -nE '^\\s*(from|import) +(scripts|release|lib)\\b' '$HERE/archive.py'"
  chk "archive.py states its role in a header comment" bash -c "head -n 12 '$HERE/archive.py' | grep -qi 'vendored'"
}

case_tag_binding() {
  keys
  mkbuild "$T/build"
  local future="frontend-29991231-2359-abc1234"
  bash "$REL/package.sh" "$T/build" "$future" "$T/f" >/dev/null 2>&1
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/f" "$future"
  chk "a far-future tag: exit 2" [ "$RC" -eq 2 ]
  chk "a far-future tag: no signature" test ! -e "$T/f/SHA256SUMS.sig"
  chk "a far-future tag: the reason names the clock" grep -qi 'ahead' <<<"$OUT"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "no expected tag: exit 2" [ "$RC" -eq 2 ]
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG2"
  chk "an expected tag that is not the archive's: exit 2" [ "$RC" -eq 2 ]
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "frontend-latest"
  chk "a malformed expected tag: exit 2" [ "$RC" -eq 2 ]
  chk "none of these left a signature" test ! -e "$T/out/SHA256SUMS.sig"
  # in CI the committed signers file is mandatory
  CI=true RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "CI set and RELEASE_ALLOWED_SIGNERS unset: exit 2" [ "$RC" -eq 2 ]
  chk "CI set and RELEASE_ALLOWED_SIGNERS unset: no signature" test ! -e "$T/out/SHA256SUMS.sig"
  CI=true RELEASE_ALLOWED_SIGNERS="$T/allowed" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "CI set with the signers file: signs" [ "$RC" -eq 0 ]
  # release mode: verify.sh needs the expected tag
  RELEASE_MODE=1 run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "RELEASE_MODE=1 without an expected tag: exit 2" [ "$RC" -eq 2 ]
  RELEASE_MODE=1 run bash "$REL/verify.sh" "$T/out" "$T/allowed" "$TAG"
  chk "RELEASE_MODE=1 with the expected tag: verifies" [ "$RC" -eq 0 ]
}

case_sign_private_copies() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  # the archive in the out directory is replaced while ssh-keygen runs: what was signed is not what is there
  mkdir -p "$T/fakebin"
  printf '#!/bin/sh\ncase " $* " in *" -Y sign "*) echo tampered >> "%s/out/%s.tar.gz" ;; esac\nexec "%s" "$@"\n' "$T" "$TAG" "$REAL_SSH_KEYGEN" > "$T/fakebin/ssh-keygen"
  chmod +x "$T/fakebin/ssh-keygen"
  PATH="$T/fakebin:$PATH" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out" "$TAG"
  chk "a swapped archive: sign fails" [ "$RC" -ne 0 ]
  chk "a swapped archive: no signature left" test ! -e "$T/out/SHA256SUMS.sig"
}

case_check_build_allow_list() {
  one() { # <label> <break-command run inside the build>
    rm -rf "$T/build"
    mkbuild "$T/build"
    (cd "$T/build" && eval "$2")
    run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
    chk "$1: exit 1" [ "$RC" -eq 1 ]
    chk "$1: says FAILED" grep -q '^check-build: FAILED' <<<"$OUT"
  }
  # each of these is also listed in the manifest, so that the rule under test (not "unlisted file") is what refuses it
  listit() { python3 -I -c 'import json,sys; m=json.load(open("asset-manifest.json")); m["files"][sys.argv[1]]="/"+sys.argv[1]; json.dump(m,open("asset-manifest.json","w"))' "$1"; }
  one "a .env file" "echo SECRET=1 > .env && listit .env"
  one "a dot directory" "mkdir .git && echo x > .git/config && listit .git/config"
  one "a dot file in static" "echo x > static/js/.hidden && listit static/js/.hidden"
  one "a service worker" "echo x > sw.js && listit sw.js"
  one "a service worker named by pattern" "echo x > service-worker-v2.js && listit service-worker-v2.js"
  one "another html page" "echo '<html></html>' > admin.html && listit admin.html"
  one "an upper-case source map" "echo '{}' > static/js/main.abc1234.JS.MAP && listit static/js/main.abc1234.JS.MAP"
  one "a file that no manifest lists and no allow-list names" "echo x > static/js/extra.js"
  one "a file over 50 MB that the manifest lists" "head -c 51000000 /dev/zero > static/js/big.js && echo '{\"files\": {\"main.js\": \"/static/js/main.abc1234.js\", \"main.css\": \"/static/css/main.aaa1111.css\", \"c.js\": \"/static/js/321.def5678.chunk.js\", \"b\": \"/static/js/big.js\", \"index.html\": \"/index.html\"}}' > asset-manifest.json"
  # controls: the allow-listed names pass
  rm -rf "$T/build"
  mkbuild "$T/build"
  (cd "$T/build" && echo x > favicon.ico && echo x > robots.txt && echo '{}' > manifest.json && echo x > static/js/main.abc1234.js.LICENSE.txt)
  run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
  chk "control: favicon, robots.txt, manifest.json and a LICENSE.txt pass" [ "$RC" -eq 0 ]
}

# --- cases: the CI gate (ci-green.sh) ------------------------------------------------------------------------------

FIXTURES="$HERE/fixtures/ci-green"
GATE_SHA="0123456789abcdef0123456789abcdef01234567"
REQUIRED='["unit", "lint", "build", "e2e-mocked"]'

# gate_dir: a private copy of the baseline fixtures in $T/fx plus the required list in $T/fx/required.json.
gate_dir() {
  mkdir -p "$T/fx"
  cp "$FIXTURES/check-runs.json" "$FIXTURES/workflow-runs.json" "$T/fx/"
  printf '%s\n' "$REQUIRED" > "$T/fx/required.json"
}

# edit <file> <jq-filter> [jq args...]: rewrites a fixture in place.
edit() {
  local f="$T/fx/$1" filter="$2"
  shift 2
  jq "$@" "$filter" "$f" > "$f.new" && mv "$f.new" "$f"
}

gate() { run bash "$REL/ci-green.sh" "${1:-$GATE_SHA}" "$T/fx/required.json" --from-dir "$T/fx"; }

case_gate_green() {
  gate_dir
  gate
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "prints ci-green: OK 4 checks" [ "$OUT" = "ci-green: OK 4 checks" ]
  # a check that is not required (build-e2e) may be red
  edit check-runs.json '(.check_runs[] | select(.name == "build-e2e")) |= (.conclusion = "failure")'
  gate
  chk "a red check that is not required does not matter" [ "$RC" -eq 0 ]
  # the pages of a paginated listing arrive as several JSON documents in one file
  edit check-runs.json '{total_count: 5, check_runs: .check_runs[0:2]}'
  jq '{total_count: 5, check_runs: .check_runs[2:]}' "$FIXTURES/check-runs.json" >> "$T/fx/check-runs.json"
  gate
  chk "pages joined: the gate sees runs from every page" [ "$RC" -eq 0 ]
}

case_gate_rerun_failed() {
  gate_dir
  # unit passed, then a re-run of it failed: the newest run decides
  edit check-runs.json '.check_runs += [(.check_runs[] | select(.name == "unit") | .id = 200 | .conclusion = "failure")]'
  gate
  chk "a failed re-run after a success is not green" [ "$RC" -eq 1 ]
  chk "the output names the check" grep -q 'unit' <<<"$OUT"
  chk "the output never says OK" bash -c '! grep -q "ci-green: OK" <<<"$1"' _ "$OUT"
  # the other way round: failed first, green on re-run
  gate_dir
  edit check-runs.json '(.check_runs[] | select(.name == "unit")) |= (.conclusion = "failure") | .check_runs += [(.check_runs[] | select(.name == "unit") | .id = 200 | .conclusion = "success")]'
  gate
  chk "a green re-run after a failure is green (control)" [ "$RC" -eq 0 ]
}

case_gate_missing_or_wrong() {
  local filter label
  while IFS='|' read -r label filter; do
    [ -n "$label" ] || continue
    gate_dir
    edit check-runs.json "$filter"
    gate
    chk "$label: exit 1" [ "$RC" -eq 1 ]
    chk "$label: not OK" bash -c '! grep -q "ci-green: OK" <<<"$1"' _ "$OUT"
  done <<'EOF'
a required check is missing|.check_runs |= map(select(.name != "lint"))
a check from another app|(.check_runs[] | select(.name == "lint") | .app.slug) = "other-app"
a name that only contains the required name|(.check_runs[] | select(.name == "lint") | .name) = "lint-extra"
a name in another case|(.check_runs[] | select(.name == "lint") | .name) = "Lint"
a check still running|(.check_runs[] | select(.name == "build")) |= (.status = "in_progress" | .conclusion = null)
a check that is not completed although its conclusion says success|(.check_runs[] | select(.name == "build") | .status) = "queued"
a skipped check|(.check_runs[] | select(.name == "build") | .conclusion) = "skipped"
a cancelled check|(.check_runs[] | select(.name == "build") | .conclusion) = "cancelled"
a neutral check|(.check_runs[] | select(.name == "build") | .conclusion) = "neutral"
a check run of another commit|(.check_runs[] | select(.name == "e2e-mocked") | .head_sha) = "ffffffffffffffffffffffffffffffffffffffff"
EOF
}

case_gate_only_ci_runs() {
  local filter label
  while IFS='|' read -r label filter; do
    [ -n "$label" ] || continue
    gate_dir
    edit workflow-runs.json "$filter"
    gate
    chk "$label: exit 1" [ "$RC" -eq 1 ]
    chk "$label: not OK" bash -c '! grep -q "ci-green: OK" <<<"$1"' _ "$OUT"
  done <<'EOF'
a workflow_dispatch run of ci.yml|.workflow_runs[0].event = "workflow_dispatch"
a schedule run|.workflow_runs[0].event = "schedule"
a run of another workflow file|.workflow_runs[0].path = ".github/workflows/release.yml"
a workflow file whose name only starts with ci.yml|.workflow_runs[0].path = ".github/workflows/ci.yml.evil.yml"
a workflow file with a suffix that is not a ref|.workflow_runs[0].path = ".github/workflows/ci.ymlx@refs/heads/master"
a run of another commit|.workflow_runs[0].head_sha = "ffffffffffffffffffffffffffffffffffffffff"
no workflow run at all|.workflow_runs = []
EOF
  # control: a pull_request run of ci.yml on that commit counts
  gate_dir
  edit workflow-runs.json '.workflow_runs[0].event = "pull_request" | .workflow_runs[0].path = ".github/workflows/ci.yml@refs/pull/1/merge"'
  gate
  chk "control: a pull_request run of ci.yml counts" [ "$RC" -eq 0 ]
  # the release workflow's own jobs (named like a required check, running now) do not break or satisfy the gate
  gate_dir
  edit check-runs.json '.check_runs += [{id: 900, name: "build", head_sha: $sha, status: "in_progress", conclusion: null, app: {slug: "github-actions"}, check_suite: {id: 99}, details_url: "https://github.com/example/example/actions/runs/2002/job/9"}]' --arg sha "$GATE_SHA"
  edit workflow-runs.json '.workflow_runs += [{id: 2002, event: "workflow_dispatch", head_sha: $sha, path: ".github/workflows/release.yml", check_suite_id: 99}]' --arg sha "$GATE_SHA"
  gate
  chk "a running job of the release workflow named build is ignored" [ "$RC" -eq 0 ]
  gate_dir
  edit check-runs.json '(.check_runs[] | select(.name == "build")) |= (.id = 900 | .details_url = "https://github.com/example/example/actions/runs/2002/job/9")'
  edit workflow-runs.json '.workflow_runs += [{id: 2002, event: "workflow_dispatch", head_sha: $sha, path: ".github/workflows/release.yml", check_suite_id: 99}]' --arg sha "$GATE_SHA"
  gate
  chk "a green build from a run that is not ci.yml on push or pull_request does not satisfy build" [ "$RC" -eq 1 ]
}

case_gate_arguments() {
  gate_dir
  run bash "$REL/ci-green.sh"
  chk "no arguments: exit 2" [ "$RC" -eq 2 ]
  run bash "$REL/ci-green.sh" "not-a-sha" "$T/fx/required.json" --from-dir "$T/fx"
  chk "a sha that is not 40 hex digits: exit 2" [ "$RC" -eq 2 ]
  run bash "$REL/ci-green.sh" "$GATE_SHA" "$T/fx/missing.json" --from-dir "$T/fx"
  chk "a missing required list: exit 2" [ "$RC" -eq 2 ]
  local bad
  for bad in '[]' '{"a": 1}' '["unit", 3]' '["unit", ""]' 'not json' '["un it; x"]'; do
    printf '%s\n' "$bad" > "$T/fx/bad.json"
    run bash "$REL/ci-green.sh" "$GATE_SHA" "$T/fx/bad.json" --from-dir "$T/fx"
    chk "a required list that is $bad: exit 2" [ "$RC" -eq 2 ]
  done
  rm "$T/fx/workflow-runs.json"
  gate
  chk "a missing fixture file: exit 2" [ "$RC" -eq 2 ]
}

# fake_gh_ci <mode>: a gh that serves the fixtures for the two listings the gate asks for and logs its arguments.
fake_gh_ci() {
  mkdir -p "$T/fakebin"
  cat > "$T/fakebin/gh" <<EOF
#!/bin/bash
echo "\$*" >> "$T/gh.log"
case "\$*" in
  *"commits/$GATE_SHA/check-runs"*"--paginate"*) [ "$1" = failcheck ] && exit 1; cat "$T/fx/check-runs.json" ;;
  *"actions/runs?head_sha=$GATE_SHA"*"--paginate"*) [ "$1" = failruns ] && exit 1; cat "$T/fx/workflow-runs.json" ;;
  *) echo "unexpected gh call" >&2; exit 9 ;;
esac
EOF
  chmod +x "$T/fakebin/gh"
}

case_gate_live_listing() {
  gate_dir
  fake_gh_ci ok
  PATH="$T/fakebin:$PATH" GITHUB_REPOSITORY="example/example" run bash "$REL/ci-green.sh" "$GATE_SHA" "$T/fx/required.json"
  chk "the live path reads both listings and passes" [ "$RC" -eq 0 ]
  chk "it asked for the commit's check runs, all of them, paginated" grep -qE "repos/example/example/commits/$GATE_SHA/check-runs\?per_page=100&filter=all .*--paginate|--paginate .*repos/example/example/commits/$GATE_SHA/check-runs\?per_page=100&filter=all" "$T/gh.log"
  chk "it asked for the workflow runs of that commit, paginated" grep -qE "repos/example/example/actions/runs\?head_sha=$GATE_SHA&per_page=100" "$T/gh.log"
  local mode
  for mode in failcheck failruns; do
    fake_gh_ci "$mode"
    PATH="$T/fakebin:$PATH" GITHUB_REPOSITORY="example/example" run bash "$REL/ci-green.sh" "$GATE_SHA" "$T/fx/required.json"
    chk "$mode: a gh that fails is never green (exit 1)" [ "$RC" -eq 1 ]
    chk "$mode: reported as a listing that could not be read" grep -q 'could not be listed' <<<"$OUT"
    chk "$mode: never prints OK" bash -c '! grep -q "ci-green: OK" <<<"$1"' _ "$OUT"
  done
  PATH="$T/fakebin:$PATH" run bash "$REL/ci-green.sh" "$GATE_SHA" "$T/fx/required.json"
  chk "without GITHUB_REPOSITORY and without --from-dir: exit 2" [ "$RC" -eq 2 ]
}

case_required_file() {
  local f="$HERE/../../ops/release/required-checks.json" ci="$HERE/../../.github/workflows/ci.yml" n
  chk "required-checks.json is a non-empty list of names" jq -e 'type == "array" and length > 0 and all(type == "string" and test("^[A-Za-z0-9_.-]+$"))' "$f"
  for n in $(jq -r '.[]' "$f"); do
    chk "ci.yml has a job named $n" grep -qE "^    name: $n\$" "$ci"
  done
}

# --- cases: publishing (publish.sh, against a fake gh) ---------------------------------------------------------------

PUB_SHA="abc1234000000000000000000000000000000000"

# publish_env: a release signed with k1 in $T/out, the fake gh first on PATH, an empty fake GitHub in $T/gh.
publish_env() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return 1; }
  mkdir -p "$T/fakebin" "$T/gh"
  cp "$HERE/fixtures/fake-gh-publish.sh" "$T/fakebin/gh"
  chmod +x "$T/fakebin/gh"
}

publish() {
  PATH="$T/fakebin:$PATH" FAKE_GH_STATE="$T/gh" GITHUB_REPOSITORY="example/example" GITHUB_SHA="${PUB_SHA_OVERRIDE:-$PUB_SHA}" \
    run bash "$REL/publish.sh" "${1:-$T/out}" "${2:-$TAG}" "${3:-$T/allowed}"
}

ghlog() { cat "$T/gh/gh.log" 2>/dev/null; }

case_publish_happy() {
  publish_env || return
  publish
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "says published and the tag" [ "$OUT" = "publish: published $TAG" ]
  chk "the release is public, not a prerelease, for the commit" jq -e --arg t "$TAG" --arg s "$PUB_SHA" '.[0] | .tag_name == $t and .draft == false and .prerelease == false and .target_commitish == $s' "$T/gh/releases.json"
  chk "it has the archive, SHA256SUMS and the signature" jq -e --arg a "$TAG.tar.gz" '[.[0].assets[].name] | sort == ["SHA256SUMS", "SHA256SUMS.sig", $a]' "$T/gh/releases.json"
  chk "it is the latest release" [ "$(cat "$T/gh/latest")" = "$TAG" ]
  # order: it is created as a draft first, the assets are read back, only then is it published
  chk "created as a draft, targeting the commit" grep -qE "^release create $TAG .*--draft" <<<"$(ghlog)"
  chk "created with --target of the commit" grep -q -- "--target $PUB_SHA" <<<"$(ghlog)"
  local create dl patch
  create="$(ghlog | grep -n '^release create' | head -1 | cut -d: -f1)"
  dl="$(ghlog | grep -n 'releases/assets/' | head -1 | cut -d: -f1)"
  patch="$(ghlog | grep -n 'PATCH' | head -1 | cut -d: -f1)"
  chk "draft, then the read-back, then the publishing call" [ -n "$create" ] && [ -n "$dl" ] && [ -n "$patch" ] && [ "$create" -lt "$dl" ] && [ "$dl" -lt "$patch" ]
  chk "the notes name no server" bash -c '! grep -qiE "https?://|[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+" <<<"$(grep -m1 "^release create" "$1")"' _ "$T/gh/gh.log"
  chk "no delete call" bash -c '! grep -q DELETE "$1"' _ "$T/gh/gh.log"
}

case_publish_refuses_existing() {
  publish_env || return
  printf '%s %s\n' "$TAG" "$PUB_SHA" > "$T/gh/tags"
  publish
  chk "an existing tag: exit 1" [ "$RC" -eq 1 ]
  chk "an existing tag: nothing created" bash -c '! grep -q "^release create" "$1"' _ "$T/gh/gh.log"
  rm -rf "$T/gh"; mkdir -p "$T/gh"
  jq -n --arg t "$TAG" '[{id: 7, tag_name: $t, draft: true, prerelease: false, assets: []}]' > "$T/gh/releases.json"
  publish
  chk "an existing draft of that tag: exit 1" [ "$RC" -eq 1 ]
  chk "an existing draft of that tag: nothing created" bash -c '! grep -q "^release create" "$1"' _ "$T/gh/gh.log"
  chk "an existing draft is not deleted either" bash -c '! grep -q DELETE "$1"' _ "$T/gh/gh.log"
}

case_publish_bad_upload() {
  local what
  publish_env || return
  for what in FAKE_GH_CORRUPT_ASSET FAKE_GH_DROP_ASSET; do
    rm -rf "$T/gh"; mkdir -p "$T/gh"
    env "$what=1" PATH="$T/fakebin:$PATH" FAKE_GH_STATE="$T/gh" GITHUB_REPOSITORY="example/example" GITHUB_SHA="$PUB_SHA" \
      bash "$REL/publish.sh" "$T/out" "$TAG" "$T/allowed" >"$T/pub.out" 2>&1
    RC=$?
    OUT="$(cat "$T/pub.out")"
    chk "$what: exit 1" [ "$RC" -eq 1 ]
    chk "$what: never published" bash -c '! grep -q PATCH "$1"' _ "$T/gh/gh.log"
    chk "$what: the draft is deleted" jq -e 'length == 0' "$T/gh/releases.json"
    chk "$what: no tag was made" test ! -s "$T/gh/tags"
  done
}

case_publish_patch_fails() {
  publish_env || return
  FAKE_GH_PATCH_FAIL=1 publish
  chk "the publishing call fails: exit 1" [ "$RC" -eq 1 ]
  chk "the draft is deleted" jq -e 'length == 0' "$T/gh/releases.json"
}

case_publish_not_latest_keeps_release() {
  publish_env || return
  FAKE_GH_PATCH_LIES=1 publish
  chk "published but not the latest: exit 1" [ "$RC" -eq 1 ]
  chk "a published release is never deleted" bash -c '! grep -q DELETE "$1"' _ "$T/gh/gh.log"
  chk "the published release is still there" jq -e 'length == 1 and .[0].draft == false' "$T/gh/releases.json"
}

case_publish_odd_outcomes() {
  publish_env || return
  FAKE_GH_TAG_WRONG=1 publish
  chk "a tag at another commit: exit 1" [ "$RC" -eq 1 ]
  chk "a tag at another commit: the public release is not deleted" bash -c '! grep -q DELETE "$1"' _ "$T/gh/gh.log"
  rm -rf "$T/gh"; mkdir -p "$T/gh"
  FAKE_GH_PATCH_THEN_ERROR=1 publish
  chk "a lost response after publishing: exit 1" [ "$RC" -eq 1 ]
  chk "a lost response after publishing: the public release is not deleted" jq -e 'length == 1 and .[0].draft == false' "$T/gh/releases.json"
  rm -rf "$T/gh"; mkdir -p "$T/gh"
  FAKE_GH_PRERELEASE=1 publish
  chk "a prerelease draft: exit 1" [ "$RC" -eq 1 ]
  chk "a prerelease draft: nothing published, draft deleted" jq -e 'length == 0' "$T/gh/releases.json"
}

case_publish_refusals_before_gh() {
  publish_env || return
  rm -f "$T/gh/gh.log"
  publish "$T/out" "frontend-latest"
  chk "a bad tag: exit 2" [ "$RC" -eq 2 ]
  PUB_SHA_OVERRIDE="deadbee000000000000000000000000000000000" publish
  chk "a commit that is not the tag's: exit 2" [ "$RC" -eq 2 ]
  PUB_SHA_OVERRIDE="abc1234" publish
  chk "a commit that is not 40 hex digits: exit 2" [ "$RC" -eq 2 ]
  PATH="$T/fakebin:$PATH" FAKE_GH_STATE="$T/gh" GITHUB_SHA="$PUB_SHA" run bash "$REL/publish.sh" "$T/out" "$TAG" "$T/allowed"
  chk "no repository: exit 2" [ "$RC" -eq 2 ]
  run bash "$REL/publish.sh" "$T/out" "$TAG"
  chk "missing argument: exit 2" [ "$RC" -eq 2 ]
  # a release that does not verify is not published
  publish "$T/out" "$TAG" "$T/allowed2"
  chk "signed by a key the committed file does not list: exit 1" [ "$RC" -eq 1 ]
  printf x >> "$T/out/$TAG.tar.gz"
  publish
  chk "a tampered archive: exit 1" [ "$RC" -eq 1 ]
  chk "none of these called gh" test ! -e "$T/gh/gh.log"
}

# --- runner ------------------------------------------------------------------------------------------------------

run_case() {
  local fn="$1" name="$2"
  # RELEASE_TEST_ONLY=<regex on case function names> runs only those cases (a quick loop for mutation checks).
  if [ -n "${RELEASE_TEST_ONLY:-}" ] && ! [[ "$fn" =~ $RELEASE_TEST_ONLY ]]; then return; fi
  TOTAL=$((TOTAL + 1))
  echo "== $name"
  if (
    T="$(mktemp -d "$BASE_TMP/case.XXXXXX")"
    export T
    export TMPDIR="$T/tmp"
    mkdir -p "$TMPDIR"
    unset CI RELEASE_MODE RELEASE_SIGNING_KEY RELEASE_ALLOWED_SIGNERS RELEASE_MAX_UNPACKED_BYTES RELEASE_MAX_ARCHIVE_BYTES RELEASE_MAX_MEMBERS GITHUB_REPOSITORY GITHUB_SHA GH_TOKEN GITHUB_TOKEN  # a CI runner sets several of these: every case starts without them
    "$fn"
    [ ! -e "$T/FAILED" ]
  ); then
    PASSED=$((PASSED + 1))
  else
    FAILED_NAMES="$FAILED_NAMES
  - $name"
  fi
}

run_case case_roundtrip "package, sign and verify succeed"
run_case case_tampered_archive "a tampered archive fails"
run_case case_wrong_key "a signature by another key fails"
run_case case_edited_sums "an edited SHA256SUMS fails"
run_case case_other_namespace "a signature in another namespace fails"
run_case case_archive_shape "the archive holds only ./ paths, regular files and directories, owner 0, fixed time and modes"
run_case case_reproducible "the archive is reproducible"
run_case case_stale_sig_replaced "a stale SHA256SUMS.sig is replaced, not kept"
run_case case_sign_empty_key "sign refuses an empty key"
run_case case_sign_refuses_layout "sign refuses an unexpected file, a bad tag and symbolic links"
run_case case_sign_sums_mismatch "sign refuses a SHA256SUMS that does not match the archive"
run_case case_key_not_on_disk "the key never appears on disk or in output, with or without bash -x"
run_case case_sign_nosig "sign fails when ssh-keygen exits 0 without signing"
run_case case_sign_stale_committed_key "sign refuses a key the committed allowed_signers does not list"
run_case case_sign_bad_key_text "sign refuses a key that is not a key"
run_case case_package_refusals "package refuses a bad tag, a missing build, symbolic links and special files"
run_case case_replay "a replayed old release is refused"
run_case case_verify_layout "verify refuses a missing or empty signature, extra files, a missing or linked archive"
run_case case_verify_sums_format "verify refuses a SHA256SUMS that is not exactly one well-formed line"
run_case case_verify_archive_members "verify refuses traversal, absolute, link, device and odd members even when signed"
run_case case_verify_not_a_tar "verify refuses an archive that is not a gzip tar"
run_case case_verify_size_limits "size, member-count and zip-bomb limits hold in verify and sign"
run_case case_sign_refuses_unsafe_archive "sign refuses an archive with unsafe members"
run_case case_verify_parser_differentials "verify refuses PAX and sparse records, odd owners, root-entry tricks, data after the end marker and a damaged gzip"
run_case case_limits_only_lower "an environment value can lower a size limit but never raise it"
run_case case_sign_sig_directory "sign refuses a directory in place of the old signature, with a reason"
run_case case_sign_key_not_inherited "the signing key is not inherited by the commands sign runs"
run_case case_header_controls "hand-made canonical archives (long names, 255-byte names) verify"
run_case case_header_differentials "verify refuses headers that tarfile and bsdtar read differently (size, mode, prefix, magic, type, checksum)"
run_case case_path_limits "verify refuses a 300-byte component and a 6000-byte path"
run_case case_default_limits_match_puller "the default limits are the puller's: 5000 members, 200 MB unpacked"
run_case case_vendored_copy_pinned "archive.py's sha256 is recorded in docs/handoff/vendored-copies.md"
run_case case_tag_binding "sign needs the expected tag, refuses a future tag, needs the signers file in CI; release-mode verify needs the tag"
run_case case_sign_private_copies "sign signs private copies and refuses a directory that changed meanwhile"
run_case case_check_build_allow_list "check-build refuses dot files, service workers, other html, unlisted files and files over 50 MB"
run_case case_check_build_ok "check-build accepts the fake build"
run_case case_check_build_refusals "check-build refuses a bad root, title, script, manifest, map file, origin or size"
run_case case_check_build_silent "check-build never prints the API origin"
run_case case_gate_green "ci-green passes when every required check's newest run succeeded"
run_case case_gate_rerun_failed "ci-green fails when a re-run of a required check failed after an earlier success"
run_case case_gate_missing_or_wrong "ci-green fails on a missing check, another app, a look-alike name, an unfinished, skipped or other-commit check"
run_case case_gate_only_ci_runs "ci-green counts only ci.yml runs of push or pull_request events on that commit"
run_case case_gate_arguments "ci-green refuses bad arguments, a bad required list and missing fixtures"
run_case case_gate_live_listing "ci-green reads both listings with gh and fails closed when gh fails"
run_case case_required_file "required-checks.json names jobs that ci.yml has"
run_case case_publish_happy "publish creates a draft, reads the assets back, then publishes and confirms"
run_case case_publish_refuses_existing "publish refuses a tag or draft that already exists and touches nothing"
run_case case_publish_bad_upload "publish deletes its draft and never publishes when an asset is corrupted or missing"
run_case case_publish_patch_fails "publish deletes its draft when publishing fails"
run_case case_publish_not_latest_keeps_release "publish never deletes a release that is already public"
run_case case_publish_odd_outcomes "publish never deletes a public release (tag at another commit, a lost response) and refuses a prerelease"
run_case case_publish_refusals_before_gh "publish refuses bad arguments and unverifiable releases before it calls gh"

echo
if [ "$PASSED" -eq "$TOTAL" ]; then
  echo "PASS $PASSED/$TOTAL"
  exit 0
fi
echo "failed cases:$FAILED_NAMES"
echo "FAIL $PASSED/$TOTAL"
exit 1
