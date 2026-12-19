#!/usr/bin/env bash
# Docker test of the preview seed against the REAL backend: refusals write nothing, the seed verifies, a second run adds
# nothing, no mail is sent, every login answers as designed, each role sees what it should (workspaces, users,
# datasets), nothing prints a password, a refusal writes no dataset and the upload task's duplicate guard holds.
#   npm run test:seed-real          (local only until 3.0-5; needs Docker and the preview's ports 8010 and 8025)
# It starts with `scripts/preview.sh up --reset --no-frontend --no-seed` (a migrated database holding only the bootstrap
# login), uses only the compose project shoonya-preview*, and leaves the stack running (scripts/preview.sh down stops it).
# The last line is "PASS <passed>/<total>"; the exit code is 1 when a case failed. Bash 3.2 compatible (macOS).
set -u

cd "$(git rev-parse --show-toplevel)" || exit 2
PROJECT="${PREVIEW_PROJECT:-shoonya-preview}"
case "$PROJECT" in
  shoonya-preview*) ;;
  *) echo "PREVIEW_PROJECT must start with shoonya-preview" >&2; exit 2 ;;
esac
API="http://localhost:${PREVIEW_API_PORT:-8010}"
MAIL="http://localhost:${PREVIEW_MAIL_PORT:-8025}"
export PREVIEW_API_PORT="${PREVIEW_API_PORT:-8010}" PREVIEW_MAIL_PORT="${PREVIEW_MAIL_PORT:-8025}" PREVIEW_WEB_PORT="${PREVIEW_WEB_PORT:-3010}"
MAIN_CHECKOUT="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"
export CORE_DIR="${CORE_DIR:-$(dirname "$MAIN_CHECKOUT")/backend-preview}"
STATE="ops/preview/.state"
ACC="$STATE/accounts.local.json"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
TOTAL=17
PASSED=0
: > "$WORK/captured.txt"

C() { docker compose -p "$PROJECT" -f ops/preview/compose.preview.yml "$@"; }
sql() { C exec -T db psql -U preview -d main -Atc "$1"; }
RUN_SEED="import runpy; runpy.run_path('/seed/seed_preview.py', run_name='__main__')"
RUN_VERIFY="import runpy; runpy.run_path('/seed/verify_seed.py', run_name='__main__')"
now_ms() { python3 -I -c 'import time; print(int(time.time() * 1000))'; }
pw() { node scripts/seed/accounts-file.js password "$ACC" "$1" 2> /dev/null; }
finish() { # <name> <ok: 0 passes> <why>
  if [ "$2" -eq 0 ]; then
    PASSED=$((PASSED + 1))
    echo "ok   $1"
  else
    echo "FAIL $1: ${3:-?}"
  fi
}
users() { sql 'select count(*) from "user"'; }
datasets() { sql 'select count(*) from dataset_instance'; }
manifest() { python3 -I -c 'import json, sys
d = json.load(open(sys.argv[1]))
for part in sys.argv[2:]:
    d = d[part]
print(d)' "$STATE/manifest.json" "$@"; }

# login <key|email> <password>: body in $WORK/login.json, prints the status code
login() {
  curl -s -o "$WORK/login.json" -w '%{http_code}' -X POST "$API/users/auth/jwt/create" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1@preview.shoonya.invalid\",\"password\":\"$2\"}"
}
token() { # <key>
  login "$1" "$(pw "$1")" > /dev/null
  python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1])).get("access", ""))' "$WORK/login.json"
}
# get <token> <path>: body in $WORK/body.json, prints the status code
get() { curl -s -o "$WORK/body.json" -w '%{http_code}' -H "Authorization: JWT $1" "$API$2"; }
names() { # the sorted workspace names or addresses of $WORK/body.json, joined by |
  python3 -I -c 'import json, sys
rows = json.load(open(sys.argv[1]))
print("|".join(sorted(r.get("workspace_name") or r.get("instance_name") or r.get("email") or "" for r in rows)))' "$WORK/body.json"
}

echo "preparing: up --reset --no-frontend --no-seed (a migrated database with only the bootstrap login)"
if ! scripts/preview.sh up --reset --no-frontend --no-seed > "$WORK/up.txt" 2>&1; then
  tail -20 "$WORK/up.txt"
  echo "PASS 0/$TOTAL"
  exit 1
fi
node scripts/seed/accounts-file.js ensure "$ACC" --source seed || exit 1
BASE_USERS="$(users)"
BASE_DATASETS="$(datasets)"

# 1-4: a refusal exits with its code, says why, and leaves the user table as it was
refusal() { # <case> <name> <exit code> <text> <env assignment>
  local out rc after
  out="$(C exec -T -e "$5" web python manage.py shell -c "$RUN_SEED" < "$ACC" 2>&1)"
  rc=$?
  after="$(users)"
  printf '%s\n' "$out" >> "$WORK/captured.txt"
  if [ "$rc" -eq "$3" ] && printf '%s\n' "$out" | grep -qF "$4" && [ "$after" = "$BASE_USERS" ] && [ "$(datasets)" = "$BASE_DATASETS" ]; then
    finish "$1 $2" 0
  else
    finish "$1 $2" 1 "exit $3 and '$4' and $BASE_USERS users, $BASE_DATASETS datasets (got exit $rc, $after users, $(datasets) datasets, output: $(printf '%s' "$out" | tail -2 | tr '\n' ' '))"
  fi
}
refusal 1 "SHOONYA_PREVIEW=0 is refused" 3 "SHOONYA_PREVIEW is not 1" SHOONYA_PREVIEW=0
refusal 2 "ENV=prod is refused" 4 "ENV is not dev or ci" ENV=prod
refusal 3 "PROD_SECURITY=true is refused" 5 "production settings or a database that is not the preview's" PROD_SECURITY=true
refusal 4 "DB_USER=someone is refused" 5 "production settings or a database that is not the preview's" DB_USER=someone

# 5: a user outside the preview domain makes the seed refuse (exit 10 from preview.sh, the seed's own 6)
C exec -T web python manage.py shell -c "from users.models import User; User.objects.create_user(email='outsider@example.invalid', invited_by=None)" > /dev/null 2>&1
WITH_OUTSIDER="$(users)"
scripts/preview.sh seed > "$WORK/o5.out" 2> "$WORK/o5.err"
rc=$?
cat "$WORK/o5.out" "$WORK/o5.err" >> "$WORK/captured.txt"
ok=0
[ "$rc" -eq 10 ] || ok=1
grep -qF "1 user(s) outside @preview.shoonya.invalid" "$WORK/o5.err" || ok=1
grep -qF "scripts/preview.sh up --reset" "$WORK/o5.err" || ok=1
[ "$(users)" = "$WITH_OUTSIDER" ] || ok=1
[ "$(datasets)" = "$BASE_DATASETS" ] || ok=1
C exec -T web python manage.py shell -c "from users.models import User; User.objects.filter(email='outsider@example.invalid').delete()" > /dev/null 2>&1
[ "$(users)" = "$BASE_USERS" ] || ok=1
finish "5 a non-seed user makes the seed refuse" $ok "exit 10 with the hint, nothing written (got exit $rc: $(tail -3 "$WORK/o5.err" | tr '\n' ' '))"

# 6: the seed runs and verifies
T0="$(now_ms)"
scripts/preview.sh seed > "$WORK/o6.out" 2> "$WORK/o6.err"
rc=$?
T1="$(now_ms)"
FIRST_MS=$((T1 - T0))
cat "$WORK/o6.out" "$WORK/o6.err" >> "$WORK/captured.txt"
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify1.txt" 2>&1
vrc=$?
cat "$WORK/verify1.txt" >> "$WORK/captured.txt"
ok=0
[ "$rc" -eq 0 ] || ok=1
[ "$vrc" -eq 0 ] && tail -1 "$WORK/verify1.txt" | grep -qE '^verify: OK \([0-9]+ checks\)$' || ok=1
COUNTS="$(python3 -I -c 'import json, sys
m = json.load(open(sys.argv[1]))
c = m["counts"]["dataItems"]
print(len(m["datasets"]), sum(c.values()), c["en-kok-pairs"], c["empty-sentences"])' "$STATE/manifest.json" 2>&1)"
[ "$COUNTS" = "12 1433 1200 0" ] || ok=1
finish "6 seeds and verifies (seed ${FIRST_MS} ms; $(tail -1 "$WORK/verify1.txt"); datasets, rows: ${COUNTS})" $ok "seed exit $rc, verify exit $vrc, manifest '12 1433 1200 0' got '$COUNTS': $(grep -v '^ok ' "$WORK/verify1.txt" | head -3 | tr '\n' '|')"

# 7: a second run adds nothing
snapshot() { sql "select (select count(*) from \"user\"), (select count(*) from organizations_organization), (select count(*) from organizations_invite), (select count(*) from workspaces_workspace), (select count(*) from workspaces_workspace_members), (select count(*) from workspaces_workspace_managers), (select count(*) from workspaces_workspace_frozen_users), (select md5(string_agg(password, ',' order by id)) from \"user\"), (select md5(string_agg(date_joined::text || activity_at::text || organization_id::text || coalesce(invited_by_id::text, '-'), ',' order by id)) from \"user\"), (select md5(string_agg(created_at::text || updated_at::text, ',' order by id)) from organizations_organization), (select md5(string_agg(created_at::text, ',' order by id)) from workspaces_workspace), (select count(*) from dataset_instance), (select count(*) from dataset_upload_log), (select count(*) from dataset_datasetbase), (select count(*) from dataset_instance_users), (select md5(string_agg(created_at::text || rows_imported::text || sha256 || filename, ',' order by id)) from dataset_upload_log), (select md5(string_agg(instance_name || coalesce(parent_instance_id::text, '-') || public_to_managers::text, ',' order by instance_id)) from dataset_instance)" 2>&1; }
cp "$STATE/manifest.json" "$WORK/manifest1.json"
SNAP1="$(snapshot)"
T0="$(now_ms)"
scripts/preview.sh seed > "$WORK/o7.out" 2> "$WORK/o7.err"
rc=$?
T1="$(now_ms)"
SECOND_MS=$((T1 - T0))
cat "$WORK/o7.out" "$WORK/o7.err" >> "$WORK/captured.txt"
SNAP2="$(snapshot)"
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify2.txt" 2>&1
vrc=$?
ok=0
[ "$rc" -eq 0 ] || ok=1
cmp -s "$WORK/manifest1.json" "$STATE/manifest.json" || ok=1
[ "$SNAP1" = "$SNAP2" ] || ok=1
[ "$vrc" -eq 0 ] || ok=1
grep -qF "SEED OK (0 created" "$WORK/o7.out" || ok=1
finish "7 a second run adds nothing (${SECOND_MS} ms)" $ok "manifest, row counts, password hashes and dates equal (exit $rc; $SNAP1 vs $SNAP2)"

# 8: no mail
MAILS="$(curl -s "$MAIL/api/v1/messages")"
printf '%s' "$MAILS" | grep -q '"total":0' && ok=0 || ok=1
finish "8 no mail is sent" $ok "Mailpit total 0 (got: $(printf '%s' "$MAILS" | cut -c1-120))"

# 9: logins answer as designed
ok=0
BAD=""
while read -r key login active; do
  if [ "$login" = "yes" ]; then
    code="$(login "$key" "$(pw "$key")")"
    if [ "$active" = "yes" ]; then
      { [ "$code" = 200 ] && grep -q '"access"' "$WORK/login.json"; } || { ok=1; BAD="$BAD $key:$code"; }
    else
      { [ "$code" = 400 ] && grep -qF "User is inactive." "$WORK/login.json"; } || { ok=1; BAD="$BAD $key:$code"; }
    fi
  else
    code="$(login "$key" "wrong-password-0123")"
    [ "$code" = 400 ] || { ok=1; BAD="$BAD $key:$code"; }
  fi
done << EOF
$(python3 -I -c 'import json
for key, a in json.load(open("scripts/seed/accounts.json"))["accounts"].items():
    if a["source"] == "seed":
        print(key, "yes" if a["login"] else "no", "yes" if a["active"] else "no")')
EOF
finish "9 logins answer as designed" $ok "13 logins answer 200 (inactive: User is inactive.), invited and requested are refused (bad:$BAD)"

# 10: each role sees what it should
post() { # <token> <path> <json>: body in $WORK/body.json, prints the status code
  curl -s -o "$WORK/body.json" -w '%{http_code}' -X POST -H "Authorization: JWT $1" -H 'Content-Type: application/json' -d "$3" "$API$2"
}
ok=0
WHY=""
MAIN_ID="$(manifest org main)"
want() { # <what> <got> <expected>
  [ "$2" = "$3" ] || { ok=1; WHY="$WHY [$1: got '$2', want '$3']"; }
}
KOK="Kokborok text (seed)"
FOUR="Archived workspace (seed)|Bengali text (seed)|Empty workspace (seed)|$KOK"
for k in owner owner_plain; do
  t="$(token "$k")"
  want "$k /workspaces/ status" "$(get "$t" /workspaces/)" 200
  want "$k /workspaces/" "$(names)" "$FOUR"
done
t="$(token manager)"
want "manager /workspaces/ status" "$(get "$t" /workspaces/)" 200
want "manager /workspaces/" "$(names)" "$KOK"
t="$(token neighbour_owner)"
want "neighbour_owner /workspaces/ status" "$(get "$t" /workspaces/)" 200
want "neighbour_owner /workspaces/" "$(names)" "Neighbour workspace (seed)"
for k in annotator admin; do
  want "$k /workspaces/ status" "$(get "$(token "$k")" /workspaces/)" 403
done
t="$(token owner_plain)"
want "owner_plain org users status" "$(get "$t" "/organizations/$MAIN_ID/users/")" 200
USERS_OF_MAIN="$(names)"
want "owner_plain org users count" "$(printf '%s\n' "$USERS_OF_MAIN" | tr '|' '\n' | wc -l | tr -d ' ')" 14
printf '%s\n' "$USERS_OF_MAIN" | grep -qF "neighbour_owner@" && { ok=1; WHY="$WHY [the neighbour is listed in main's users]"; }
want "owner_plain pending status" "$(get "$t" "/users/invite/pending_users/?organisation_id=$MAIN_ID")" 200
want "owner_plain pending users" "$(names)" "requested@preview.shoonya.invalid"
nc="$(get "$(token neighbour_owner)" "/organizations/$MAIN_ID/users/")"
{ [ "$nc" = 403 ] || [ "$nc" = 404 ]; } || { ok=1; WHY="$WHY [neighbour_owner reads main's users: $nc]"; }
want "admin projects list (K-57)" "$(get "$(token admin)" /projects/projects_list/optimized/)" 400
# datasets (3.0-3a2): the owner, a superuser, sees every organisation's; owner_plain its own organisation's 11; a manager
# only the datasets it was added to and the one public to managers; roles 1-3 and the Admin role are refused (K-57)
MAIN11="Bengali sentences (seed)|Bengali to dialect pairs (seed)|Empty sentences (seed)|English to Kokborok pairs (seed)|Kokborok QA (seed)|Kokborok QA, derived (seed)|Kokborok sentences (seed)|Kokborok summaries (seed)|Mixed-script audit (seed)|OCR placeholders (seed)|Speech placeholders (seed)"
want "owner /data/instances/ status" "$(get "$(token owner)" /data/instances/)" 200
want "owner datasets" "$(names)" "$(printf '%s\n' "$MAIN11|Neighbour sentences (seed)" | tr '|' '\n' | LC_ALL=C sort | tr '\n' '|' | sed 's/|$//')"
want "owner_plain /data/instances/ status" "$(get "$(token owner_plain)" /data/instances/)" 200
want "owner_plain datasets" "$(names)" "$(printf '%s\n' "$MAIN11" | tr '|' '\n' | LC_ALL=C sort | tr '\n' '|' | sed 's/|$//')"
want "manager /data/instances/ status" "$(get "$(token manager)" /data/instances/)" 200
want "manager datasets" "$(names)" "Bengali sentences (seed)|Kokborok QA (seed)|Kokborok sentences (seed)"
want "neighbour_owner /data/instances/ status" "$(get "$(token neighbour_owner)" /data/instances/)" 200
want "neighbour_owner datasets" "$(names)" "Neighbour sentences (seed)"
for k in admin annotator reviewer superchecker; do
  want "$k /data/instances/ status" "$(get "$(token "$k")" /data/instances/)" 403
done
KOK_PAIRS="$(manifest datasets en-kok-pairs)"
for k in owner owner_plain; do
  want "$k reads the 1,200 pairs" "$(post "$(token "$k")" /data/dataitems/get_data_items/ "{\"instance_ids\":[$KOK_PAIRS],\"dataset_type\":\"TranslationPair\"}")" 200
  want "$k pair count" "$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1])).get("count"))' "$WORK/body.json")" 1200
done
want "manager is refused the items (organisation owners only)" "$(post "$(token manager)" /data/dataitems/get_data_items/ "{\"instance_ids\":[$KOK_PAIRS],\"dataset_type\":\"TranslationPair\"}")" 403
want "neighbour_owner is not given the pairs" "$(post "$(token neighbour_owner)" /data/dataitems/get_data_items/ "{\"instance_ids\":[$KOK_PAIRS],\"dataset_type\":\"TranslationPair\"}")" 404
finish "10 each role sees what it should" $ok "$WHY"

# 11: no password anywhere it must not be
ok=0
LEAK=""
while read -r key; do
  p="$(pw "$key")"
  [ -n "$p" ] || continue
  grep -qF "$p" "$STATE/seed.log" && { ok=1; LEAK="$LEAK seed.log:$key"; }
  grep -qF "$p" "$WORK/captured.txt" && { ok=1; LEAK="$LEAK output:$key"; }
  grep -qF "$p" "$STATE/manifest.json" && { ok=1; LEAK="$LEAK manifest:$key"; }
done << EOF
$(python3 -I -c 'import json
for key, a in json.load(open("scripts/seed/accounts.json"))["accounts"].items():
    print(key)')
EOF
finish "11 the seed prints no password" $ok "no password in seed.log, the manifest or the output of cases 1-8 (leaked:$LEAK)"

# 12: verify names drift, and a rerun puts a missing seeded membership back
KOK_ID="$(manifest workspaces kok-text)"
ANNOTATOR_ID="$(manifest users annotator)"
sql "delete from workspaces_workspace_members where workspace_id = $KOK_ID and user_id = $ANNOTATOR_ID" > /dev/null
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify3.txt" 2>&1
vrc=$?
ok=0
[ "$vrc" -eq 1 ] || ok=1
grep -qF "FAIL workspace kok-text members" "$WORK/verify3.txt" || ok=1
tail -1 "$WORK/verify3.txt" | grep -qE '^verify: FAILED \(1 of [0-9]+ checks\)$' || ok=1
scripts/preview.sh seed > /dev/null 2>&1 || ok=1
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify4.txt" 2>&1 || ok=1
finish "12 verify names drift and a rerun restores the membership" $ok "verify exit 1 naming the workspace, then OK after the rerun ($(tail -1 "$WORK/verify3.txt"))"

# 13: the seeded e-mail change can be verified (both codes are set, as the real flow does), then the row is restored
ok=0
WHY=""
UT="$(token unverified)"
VERIFY_URL=/users/account/verify_email_updation/
want "wrong codes are refused" "$(post "$UT" $VERIFY_URL '{"old_email_update_code":"nope","new_email_verification_code":"nope"}')" 403
want "the seeded codes verify" "$(post "$UT" $VERIFY_URL '{"old_email_update_code":"seedoldcode01","new_email_verification_code":"seednewcode01"}')" 200
want "the address changed" "$(get "$UT" /users/account/me/fetch/ > /dev/null; python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["email"])' "$WORK/body.json")" "unverified-new@preview.shoonya.invalid"
sql "update \"user\" set email = 'unverified@preview.shoonya.invalid', unverified_email = 'unverified-new@preview.shoonya.invalid', old_email_update_code = 'seedoldcode01', new_email_verification_code = 'seednewcode01', activity_at = date_joined where username = 'unverified'" > /dev/null
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify5.txt" 2>&1 || { ok=1; WHY="$WHY [verify after the restore: $(grep -v '^ok ' "$WORK/verify5.txt" | head -2 | tr '\n' '|')]"; }
finish "13 the seeded e-mail change verifies and the row is restored" $ok "$WHY"

# 14: a refused seed writes no dataset, and a rerun puts a deleted dataset back (new id) with its rows and log
SPEECH_ID="$(manifest datasets speech)"
C exec -T web python manage.py shell -c "from dataset.models import DatasetInstance; DatasetInstance.objects.filter(pk=$SPEECH_ID).delete()" < /dev/null > /dev/null 2>&1  # the ORM cascades (the foreign keys do not)
AFTER_DELETE="$(sql 'select (select count(*) from dataset_instance), (select count(*) from dataset_datasetbase), (select count(*) from dataset_upload_log)')"
ok=0
C exec -T -e SHOONYA_PREVIEW=0 web python manage.py shell -c "$RUN_SEED" < "$ACC" > "$WORK/o14.txt" 2>&1
rc=$?
[ "$rc" -eq 3 ] || ok=1
[ "$(sql 'select (select count(*) from dataset_instance), (select count(*) from dataset_datasetbase), (select count(*) from dataset_upload_log)')" = "$AFTER_DELETE" ] || ok=1
[ "$AFTER_DELETE" = "11|1428|10" ] || ok=1
C exec -T -e ENV=prod web python manage.py shell -c "$RUN_SEED" < "$ACC" > "$WORK/o14b.txt" 2>&1
[ "$?" -eq 4 ] || ok=1
[ "$(sql 'select count(*) from dataset_instance')" = 11 ] || ok=1
scripts/preview.sh seed > "$WORK/o14c.out" 2> "$WORK/o14c.err" || ok=1
cat "$WORK/o14c.out" "$WORK/o14c.err" >> "$WORK/captured.txt"
grep -qF "SEED OK (1 created" "$WORK/o14c.out" || ok=1
[ "$(sql 'select (select count(*) from dataset_instance), (select count(*) from dataset_datasetbase), (select count(*) from dataset_upload_log)')" = "12|1433|11" ] || ok=1
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify6.txt" 2>&1 || { ok=1; WHY6="$(grep -v '^ok ' "$WORK/verify6.txt" | head -2 | tr '\n' '|')"; }
finish "14 a refused seed writes no dataset and a rerun restores one" $ok "refusals exit 3 and 4 with 11 datasets, 1,428 rows and 10 logs left; the rerun creates 1 and restores 12, 1,433, 11 (after delete: $AFTER_DELETE ${WHY6:-})"

# 15: the upload task's duplicate guard holds on a seeded file (the same path the upload route takes)
DUP_CODE="import sys, hashlib; sys.path.insert(0, '/seed'); import seed_rows
from dataset.models import DatasetInstance, DatasetUploadLog
from dataset.tasks import upload_data_to_data_instance, DatasetUploadError
from django.apps import apps
inst = DatasetInstance.objects.get(instance_name='Kokborok sentences (seed)')
text = seed_rows.csv_text('kok-sentences')
before = apps.get_model('dataset', 'SentenceText').objects.filter(instance_id=inst.pk).count()
try:
    upload_data_to_data_instance(dataset_string=text, pk=inst.pk, dataset_type='SentenceText', content_type='csv', deduplicate=False, file_sha256=seed_rows.sha256_hex(text), filename='seed-kok-sentences.csv', uploaded_by=None, force_duplicate=False)
    print('DUP uploaded again')
except DatasetUploadError as error:
    print('DUP refused: ' + str(error)[:120])
after = apps.get_model('dataset', 'SentenceText').objects.filter(instance_id=inst.pk).count()
print('DUP rows %d -> %d, logs %d' % (before, after, DatasetUploadLog.objects.filter(instance_id=inst.pk).count()))"
ok=0
C exec -T -e SHOONYA_PREVIEW=1 web python manage.py shell -c "$DUP_CODE" < /dev/null > "$WORK/o15.txt" 2>&1
grep -qF "DUP refused: This file was already uploaded to this dataset" "$WORK/o15.txt" || ok=1
grep -qF "DUP rows 40 -> 40, logs 1" "$WORK/o15.txt" || ok=1
finish "15 the duplicate-upload guard refuses the seeded file again" $ok "refused with 'already uploaded', 40 rows before and after, one log (got: $(tr '\n' '|' < "$WORK/o15.txt" | cut -c1-200))"

# 16: a deleted parent comes back with a new id and a rerun re-points the derived child at it (parent_instance_id is a
# plain integer, not a foreign key: nothing follows the parent on its own)
sdelete() { # <instance name>: delete a dataset the way the ORM does (cascade to its rows and upload log)
  C exec -T web python manage.py shell -c "from dataset.models import DatasetInstance; DatasetInstance.objects.filter(instance_name='$1').delete()" < /dev/null > /dev/null 2>&1
}
dcounts() { sql 'select (select count(*) from dataset_instance), (select count(*) from dataset_datasetbase), (select count(*) from dataset_upload_log)'; }
ok=0
WHY=""
OLD_PARENT="$(sql "select instance_id from dataset_instance where instance_name = 'Kokborok QA (seed)'")"
sdelete "Kokborok QA (seed)"
scripts/preview.sh seed > "$WORK/o16.out" 2> "$WORK/o16.err" || { ok=1; WHY="$WHY [seed exit]"; }
cat "$WORK/o16.out" "$WORK/o16.err" >> "$WORK/captured.txt"
NEW_PARENT="$(sql "select instance_id from dataset_instance where instance_name = 'Kokborok QA (seed)'")"
CHILD_PARENT="$(sql "select parent_instance_id from dataset_instance where instance_name = 'Kokborok QA, derived (seed)'")"
[ -n "$NEW_PARENT" ] && [ "$NEW_PARENT" != "$OLD_PARENT" ] || { ok=1; WHY="$WHY [the parent was not recreated with a new id: $OLD_PARENT -> $NEW_PARENT]"; }
[ "$CHILD_PARENT" = "$NEW_PARENT" ] || { ok=1; WHY="$WHY [the child points at $CHILD_PARENT, not at $NEW_PARENT]"; }
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify7.txt" 2>&1 || { ok=1; WHY="$WHY [verify: $(grep -v '^ok ' "$WORK/verify7.txt" | head -2 | tr '\n' '|')]"; }
[ "$(dcounts)" = "12|1433|11" ] || { ok=1; WHY="$WHY [counts $(dcounts)]"; }
finish "16 a rerun re-points the derived dataset at a recreated parent" $ok "parent $OLD_PARENT -> $NEW_PARENT, the child follows, verify OK, 12|1433|11 $WHY"

# 17: when the upload task raises, the whole run is rolled back: nothing created, nothing uploaded, nothing logged (a
# mutated copy of the seed gives the LAST dataset a domain the model refuses: validate_datasets does not look at it)
ok=0
WHY=""
sdelete "Speech placeholders (seed)"
sdelete "Neighbour sentences (seed)"
BEFORE17="$(dcounts)"
NEXT_ID_BEFORE="$(sql "select last_value from dataset_instance_instance_id_seq")"
mkdir -p "$WORK/mut17"
cp scripts/seed/seed_preview.py scripts/seed/seed_rows.py scripts/seed/accounts.json "$WORK/mut17/"
python3 -I - "$WORK/mut17/seed_rows.py" << 'PY'
import sys
path = sys.argv[1]
text = open(path, encoding="utf-8").read()
old = '"domain": "General",\n        "metadata_json": _metadata("neighbour-sentences")'
assert old in text, "the neighbour rows changed: update this test"
open(path, "w", encoding="utf-8").write(text.replace(old, '"domain": "Bogus",\n        "metadata_json": _metadata("neighbour-sentences")'))
PY
WEB="$(C ps -q web)"
docker exec "$WEB" rm -rf /tmp/mut17
docker cp "$WORK/mut17" "$WEB:/tmp/mut17" > /dev/null
C exec -T web python manage.py shell -c "import runpy; runpy.run_path('/tmp/mut17/seed_preview.py', run_name='__main__')" < "$ACC" > "$WORK/o17.out" 2> "$WORK/o17.err"
rc=$?
docker exec "$WEB" rm -rf /tmp/mut17
cat "$WORK/o17.out" "$WORK/o17.err" >> "$WORK/captured.txt"
[ "$rc" -eq 1 ] || { ok=1; WHY="$WHY [exit $rc, want 1]"; }
grep -qF "seed failed: DatasetUploadError" "$WORK/o17.err" || { ok=1; WHY="$WHY [no 'seed failed: DatasetUploadError': $(tail -2 "$WORK/o17.err" | tr '\n' ' ')]"; }
grep -q "^SEED OK" "$WORK/o17.out" && { ok=1; WHY="$WHY [it printed SEED OK]"; }
[ "$(dcounts)" = "$BEFORE17" ] || { ok=1; WHY="$WHY [counts changed: $BEFORE17 -> $(dcounts)]"; }
[ "$(sql "select count(*) from dataset_instance where instance_name in ('Speech placeholders (seed)', 'Neighbour sentences (seed)')")" = 0 ] || { ok=1; WHY="$WHY [a deleted dataset was recreated]"; }
NEXT_ID_AFTER="$(sql "select last_value from dataset_instance_instance_id_seq")"
scripts/preview.sh seed > "$WORK/o17b.out" 2> "$WORK/o17b.err" || { ok=1; WHY="$WHY [the real rerun failed]"; }
[ "$(dcounts)" = "12|1433|11" ] || { ok=1; WHY="$WHY [after the real rerun: $(dcounts)]"; }
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify8.txt" 2>&1 || { ok=1; WHY="$WHY [verify]"; }
finish "17 a failing upload rolls the whole run back (sequence ${NEXT_ID_BEFORE} -> ${NEXT_ID_AFTER}: ids are not rolled back)" $ok "exit 1, 'seed failed: DatasetUploadError', counts $BEFORE17 unchanged, neither deleted dataset recreated, then a real rerun restores 12|1433|11 $WHY"

echo "timing: first seed ${FIRST_MS} ms, second ${SECOND_MS} ms (both include docker compose and Django start-up)"
echo "PASS $PASSED/$TOTAL"
[ "$PASSED" -eq "$TOTAL" ] || exit 1
exit 0
