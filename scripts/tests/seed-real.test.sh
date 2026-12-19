#!/usr/bin/env bash
# Docker test of the preview seed against the REAL backend: refusals write nothing, the seed verifies, a second run adds
# nothing, no mail is sent and no Celery task reaches the worker, every login answers as designed, each role sees what it
# should (workspaces, users, datasets, projects, tasks, the bell, scheduled mails, edge-case texts), nothing prints a
# password, a refusal writes no dataset, the upload task's duplicate guard holds, and a seed that fails halfway leaves nothing
# behind.
#   npm run test:seed-real          (locally; CI runs it as the job seed-real; needs Docker and the preview's ports 8010 and 8025)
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
TOTAL=21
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
names() { # the sorted workspace names, dataset names, addresses or project titles of $WORK/body.json (a list, or a page with "results"), joined by |
  python3 -I -c 'import json, sys
rows = json.load(open(sys.argv[1]))
if isinstance(rows, dict):
    rows = rows.get("results", [])
print("|".join(sorted(r.get("workspace_name") or r.get("instance_name") or r.get("email") or r.get("title") or "" for r in rows)))' "$WORK/body.json"
}
joined() { printf '%s\n' "$@" | LC_ALL=C sort | tr '\n' '|' | sed 's/|$//'; } # the sorted arguments joined by |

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
SEED_SINCE="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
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
n = m["counts"]["notifications"]
print(len(m["datasets"]), sum(c.values()), c["en-kok-pairs"], c["empty-sentences"], len(m["projects"]), sum(m["counts"]["tasks"].values()), m["counts"]["annotations"], m["counts"]["bookmarks"], n["owner"]["total"], n["owner"]["unread"], sum(v["total"] for v in m["counts"]["scheduledMails"].values()))' "$STATE/manifest.json" 2>&1)"
[ "$COUNTS" = "13 1441 1200 0 14 319 333 4 50 10 3" ] || ok=1
finish "6 seeds and verifies (seed ${FIRST_MS} ms; $(tail -1 "$WORK/verify1.txt"); datasets, rows, pairs, empty, projects, tasks, annotations, bookmarks, owner notifications, owner unread, scheduled mails: ${COUNTS})" $ok "seed exit $rc, verify exit $vrc, manifest '13 1441 1200 0 14 319 333 4 50 10 3' got '$COUNTS': $(grep -v '^ok ' "$WORK/verify1.txt" | head -3 | tr '\n' '|')"

# 7: a second run adds nothing
snapshot() { sql "select (select count(*) from \"user\"), (select count(*) from organizations_organization), (select count(*) from organizations_invite), (select count(*) from workspaces_workspace), (select count(*) from workspaces_workspace_members), (select count(*) from workspaces_workspace_managers), (select count(*) from workspaces_workspace_frozen_users), (select md5(string_agg(password, ',' order by id)) from \"user\"), (select md5(string_agg(date_joined::text || activity_at::text || organization_id::text || coalesce(invited_by_id::text, '-'), ',' order by id)) from \"user\"), (select md5(string_agg(created_at::text || updated_at::text, ',' order by id)) from organizations_organization), (select md5(string_agg(created_at::text, ',' order by id)) from workspaces_workspace), (select count(*) from dataset_instance), (select count(*) from dataset_upload_log), (select count(*) from dataset_datasetbase), (select count(*) from dataset_instance_users), (select md5(string_agg(created_at::text || rows_imported::text || sha256 || filename, ',' order by id)) from dataset_upload_log), (select md5(string_agg(instance_name || coalesce(parent_instance_id::text, '-') || public_to_managers::text, ',' order by instance_id)) from dataset_instance), (select count(*) from projects_project), (select count(*) from tasks_task), (select count(*) from tasks_annotation), (select count(*) from projects_project_annotators), (select count(*) from projects_project_annotation_reviewers), (select count(*) from projects_project_review_supercheckers), (select count(*) from projects_project_frozen_users), (select count(*) from projects_projectbookmark), (select count(*) from notifications_notification), (select count(*) from notifications_notification_reciever_user_id), (select md5(string_agg(task_status, ',' order by id)) from tasks_task), (select md5(string_agg(annotation_status || annotation_type::text || coalesce(annotated_at::text, '-') || updated_at::text, ',' order by id)) from tasks_annotation), (select md5(string_agg(is_archived::text || is_published::text || coalesce(published_at::text, '-') || created_at::text, ',' order by id)) from projects_project), (select md5(string_agg(created_at::text, ',' order by id)) from notifications_notification), (select md5(string_agg(bookmarked_at::text, ',' order by id)) from projects_projectbookmark), (select count(*) from django_celery_beat_periodictask), (select count(*) from users_customperiodictask), (select md5(string_agg(name || enabled::text || date_changed::text || kwargs, ',' order by id)) from django_celery_beat_periodictask), (select md5(string_agg(created_at::text, ',' order by id)) from users_customperiodictask), (select md5(string_agg(enable_mail::text, ',' order by id)) from \"user\"), (select md5(string_agg(title || notification_type || coalesce(on_click, '-') || coalesce(seen_json::text, '-'), ',' order by id)) from notifications_notification)" 2>&1; }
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

# 8: no mail, and no Celery task reached the worker (the views' queued tasks ran inline inside the seed). The worker logs a
# received task as "Task <name>[<id>] received"; a control task proves that this check can see one (it is deleted again:
# verify counts the stored task results)
MAILS="$(curl -s "$MAIL/api/v1/messages")"
ok=0
printf '%s' "$MAILS" | grep -q '"total":0' || ok=1
TASK_LINE='Task [^ ]+\[[0-9a-f-]+\] received'
NOW8="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
RECEIVED="$(C logs --since "$SEED_SINCE" --until "$NOW8" celery 2> /dev/null | grep -cE "$TASK_LINE")"
[ "$RECEIVED" = 0 ] || ok=1
C logs celery 2> /dev/null | grep -q ' ready\.' || { ok=1; RECEIVED="$RECEIVED, and the worker log cannot be read"; }
sleep 1
C exec -T web python manage.py shell -c "from shoonya_backend.celery import celery_app; celery_app.send_task('celery.backend_cleanup')" < /dev/null > /dev/null 2>&1
CONTROL=0
for _ in 1 2 3 4 5 6 7 8 9 10; do
  CONTROL="$(C logs --since "$NOW8" celery 2> /dev/null | grep -cE "$TASK_LINE")"
  [ "$CONTROL" -ge 1 ] && break
  sleep 1
done
[ "$CONTROL" -ge 1 ] || ok=1
sql "delete from django_celery_results_taskresult" > /dev/null
finish "8 no mail is sent and the Celery worker received no task" $ok "Mailpit total 0 (got: $(printf '%s' "$MAILS" | cut -c1-120)); 0 received-task lines between $SEED_SINCE and $NOW8 (got $RECEIVED); the control task shows up in the log (got $CONTROL lines)"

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
# datasets (3.0-3a2): the owner, a superuser, sees every organisation's; owner_plain its own organisation's 12; a manager
# only the datasets it was added to and the one public to managers; roles 1-3 and the Admin role are refused (K-57)
MAIN12="Edge-case texts (seed)|Bengali sentences (seed)|Bengali to dialect pairs (seed)|Empty sentences (seed)|English to Kokborok pairs (seed)|Kokborok QA (seed)|Kokborok QA, derived (seed)|Kokborok sentences (seed)|Kokborok summaries (seed)|Mixed-script audit (seed)|OCR placeholders (seed)|Speech placeholders (seed)"
want "owner /data/instances/ status" "$(get "$(token owner)" /data/instances/)" 200
want "owner datasets" "$(names)" "$(printf '%s\n' "$MAIN12|Neighbour sentences (seed)" | tr '|' '\n' | LC_ALL=C sort | tr '\n' '|' | sed 's/|$//')"
want "owner_plain /data/instances/ status" "$(get "$(token owner_plain)" /data/instances/)" 200
want "owner_plain datasets" "$(names)" "$(printf '%s\n' "$MAIN12" | tr '|' '\n' | LC_ALL=C sort | tr '\n' '|' | sed 's/|$//')"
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
# the bell (3.0-3b2), before any case deletes a project: lists of 50, 1 and 0, the unread ones, every type, task links
notes() { python3 -I -c 'import json, sys
d = json.load(open(sys.argv[1]))
print(len(d) if isinstance(d, list) else 0)' "$WORK/body.json"; }
for entry in "owner 50 10" "annotator 28 3" "reviewer 12 2" "manager 23 1" "photo 1 1" "frozen 3 3" "neighbour_owner 2 2" "superchecker 2 0" "admin 0 0" "nolang 0 0"; do
  set -- $entry
  t="$(token "$1")"
  want "$1 /notifications/ status" "$(get "$t" /notifications/)" 200
  want "$1 notifications" "$(notes)" "$2"
  want "$1 /notifications/?seen=False status" "$(get "$t" "/notifications/?seen=False")" 200
  want "$1 unread notifications" "$(notes)" "$3"
done
set -- x
t="$(token owner)"
get "$t" /notifications/ > /dev/null
want "the owner's notification types" "$(python3 -I -c 'import json, sys; print(",".join(sorted(set(n["notification_type"] for n in json.load(open(sys.argv[1]))))))' "$WORK/body.json")" "add_member,project_update,publish_project,remove_member,task_reject,task_update"
want "the owner's task_reject title is the views' own" "$(python3 -I -c 'import json, sys; print(sum(1 for n in json.load(open(sys.argv[1])) if n["notification_type"] == "task_reject" and n["title"].endswith(" Some tasks reviewed by you in this project have been rejected by superchecker")))' "$WORK/body.json")" 8
want "the owner's links are relative, to a project or one of its tasks" "$(python3 -I -c 'import json, re, sys
links = [n["on_click"] for n in json.load(open(sys.argv[1]))]
print(all(re.fullmatch(r"/projects/[0-9]+(/task/[0-9]+)?", l) for l in links), any("/task/" in l for l in links))' "$WORK/body.json")" "True True"
# scheduled mails (3.0-3b2): the profile's list as the view returns it; nothing is sent
OWNER_ID="$(manifest users owner)"
MANAGER_ID="$(manifest users manager)"
sched() { python3 -I -c 'import json, sys; print(sorted((r["Report Level"], r["Schedule"], r["Project Type"], r["Status"], r["Run Count"]) for r in json.load(open(sys.argv[1]))))' "$WORK/body.json"; }
want "owner scheduled mails status" "$(get "$(token owner)" "/users/$OWNER_ID/get_scheduled_mails/")" 200
want "owner scheduled mails" "$(sched)" "[('Organization', 'Monthly', 'QuestionAnswerEditing', 'Disabled', 0), ('Organization', 'Weekly', 'TranslationEditing', 'Enabled', 0)]"
want "manager scheduled mails status" "$(get "$(token manager)" "/users/$MANAGER_ID/get_scheduled_mails/")" 200
want "manager scheduled mails" "$(sched)" "[('Workspace', 'Daily', 'TextAuditing', 'Enabled', 0)]"
want "annotator may not list scheduled mails" "$(get "$(token annotator)" "/users/$MANAGER_ID/get_scheduled_mails/")" 401
want "enable_mail of owner and manager" "$(for k in owner manager annotator; do get "$(token $k)" /users/account/me/fetch/ > /dev/null; python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["enable_mail"], end=" ")' "$WORK/body.json"; done)" "True True False "
# edge-case texts (3.0-3b2): the owner reads the eight rows, the annotator the project's tasks
EDGE_SET="$(manifest datasets edge-cases)"
want "owner reads the edge-case rows" "$(post "$(token owner)" /data/dataitems/get_data_items/ "{\"instance_ids\":[$EDGE_SET],\"dataset_type\":\"TextAudit\"}")" 200
want "edge-case rows: count, longest text, languages" "$(python3 -I -c 'import json, sys
d = json.load(open(sys.argv[1]))
print(d["count"], max(len(r["text"]) for r in d["results"]), ",".join(sorted(set(r["language"] for r in d["results"]))))' "$WORK/body.json")" "8 5000 Bengali,English,Kokborok,Urdu"
EDGE_PROJECT="$(manifest projects edge-audit)"
AT="$(token annotator)"
want "annotator's labeled edge tasks status" "$(get "$AT" "/task/?project_id=$EDGE_PROJECT&annotation_status=%5B%22labeled%22%5D")" 200
want "annotator's labeled edge tasks: 2, the right-to-left row first" "$(python3 -I -c 'import json, sys
d = json.load(open(sys.argv[1]))
print(d["total_count"], d["result"][0]["data"]["language"], d["result"][0]["data"]["text"][:11])' "$WORK/body.json")" "2 Urdu [seed 0001]"
want "annotator's unlabeled edge tasks" "$(get "$AT" "/task/?project_id=$EDGE_PROJECT&annotation_status=%5B%22unlabeled%22%5D" > /dev/null; python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["total_count"])' "$WORK/body.json")" 6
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
# the work drifts too: a task sent back by hand shows up in the task statuses of its project (a rerun does not touch the work of a
# project that exists: it only creates what is missing), and putting it back makes verify pass again
DRIFT_TASK="$(sql "select id from tasks_task where task_status = 'annotated' order by id limit 1")"
sql "update tasks_task set task_status = 'incomplete' where id = $DRIFT_TASK" > /dev/null
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify3b.txt" 2>&1
[ "$?" -eq 1 ] || ok=1
grep -qE '^FAIL project .* task statuses' "$WORK/verify3b.txt" || ok=1
scripts/preview.sh seed > /dev/null 2>&1 || ok=1
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify3c.txt" 2>&1
[ "$?" -eq 1 ] || ok=1  # the rerun does not repair it
sql "update tasks_task set task_status = 'annotated' where id = $DRIFT_TASK" > /dev/null
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify3d.txt" 2>&1 || ok=1
# and a notification changed by hand: verify names the notification types
NOTE_ID="$(sql "select id from notifications_notification where notification_type = 'add_member' order by id limit 1")"
sql "update notifications_notification set notification_type = 'task_update' where id = $NOTE_ID" > /dev/null
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify3e.txt" 2>&1
[ "$?" -eq 1 ] || ok=1
grep -qE '^FAIL notifications by type' "$WORK/verify3e.txt" || ok=1
sql "update notifications_notification set notification_type = 'add_member' where id = $NOTE_ID" > /dev/null
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify3f.txt" 2>&1 || ok=1
# and a notification read by hand: the annotator's newest one is unread by plan, verify names who has read what; then it is put back
READ_ID="$(sql "select n.id from notifications_notification n join notifications_notification_reciever_user_id r on r.notification_id = n.id where r.user_id = $ANNOTATOR_ID order by n.id desc limit 1")"
sql "update notifications_notification set seen_json = '{\"$ANNOTATOR_ID\": true}' where id = $READ_ID" > /dev/null
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify3g.txt" 2>&1
[ "$?" -eq 1 ] || ok=1
grep -qE '^FAIL annotator: [0-9]+ notification\(s\) of the projects, 3 unread' "$WORK/verify3g.txt" || ok=1
sql "update notifications_notification set seen_json = NULL where id = $READ_ID" > /dev/null
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify3h.txt" 2>&1 || ok=1
finish "12 verify names drift and a rerun restores the membership" $ok "verify exit 1 naming the workspace, then OK after the rerun ($(tail -1 "$WORK/verify3.txt")); a task sent back by hand fails the task statuses of its project, a rerun leaves it, putting it back passes; a notification of another type fails the notification types; a notification read by hand fails the annotator's unread count"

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
[ "$AFTER_DELETE" = "12|1436|11" ] || ok=1
C exec -T -e ENV=prod web python manage.py shell -c "$RUN_SEED" < "$ACC" > "$WORK/o14b.txt" 2>&1
[ "$?" -eq 4 ] || ok=1
[ "$(sql 'select count(*) from dataset_instance')" = 12 ] || ok=1
scripts/preview.sh seed > "$WORK/o14c.out" 2> "$WORK/o14c.err" || ok=1
cat "$WORK/o14c.out" "$WORK/o14c.err" >> "$WORK/captured.txt"
grep -qF "SEED OK (1 created" "$WORK/o14c.out" || ok=1
[ "$(sql 'select (select count(*) from dataset_instance), (select count(*) from dataset_datasetbase), (select count(*) from dataset_upload_log)')" = "13|1441|12" ] || ok=1
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify6.txt" 2>&1 || { ok=1; WHY6="$(grep -v '^ok ' "$WORK/verify6.txt" | head -2 | tr '\n' '|')"; }
finish "14 a refused seed writes no dataset and a rerun restores one" $ok "refusals exit 3 and 4 with 12 datasets, 1,436 rows and 11 logs left; the rerun creates 1 and restores 13, 1,441, 12 (after delete: $AFTER_DELETE ${WHY6:-})"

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
# plain integer, not a foreign key: nothing follows the parent on its own). The two projects that sample from the parent
# and the child go first (their tasks would cascade with the dataset, and a rerun only builds the work of a project it
# creates); the rerun builds them again, with their work.
sdelete() { # <instance name>: delete a dataset the way the ORM does (cascade to its rows and upload log)
  C exec -T web python manage.py shell -c "from dataset.models import DatasetInstance; DatasetInstance.objects.filter(instance_name='$1').delete()" < /dev/null > /dev/null 2>&1
}
pdelete() { # <project title>: delete a project the way the ORM does (cascade to its tasks, annotations and bookmarks); a dataset
  # that projects sample from cannot be deleted alone: its tasks would go with it and a rerun cannot bring them back
  C exec -T web python manage.py shell -c "from projects.models import Project; Project.objects.filter(title='$1').delete()" < /dev/null > /dev/null 2>&1
}
dcounts() { sql 'select (select count(*) from dataset_instance), (select count(*) from dataset_datasetbase), (select count(*) from dataset_upload_log)'; }
pcounts() { sql 'select (select count(*) from projects_project), (select count(*) from tasks_task), (select count(*) from tasks_annotation)'; }
ok=0
WHY=""
OLD_PARENT="$(sql "select instance_id from dataset_instance where instance_name = 'Kokborok QA (seed)'")"
pdelete "Kokborok QA review (seed)"
pdelete "Archived project (seed)"
[ "$(pcounts)" = "12|249|273" ] || { ok=1; WHY="$WHY [after deleting two projects: $(pcounts)]"; }
sdelete "Kokborok QA (seed)"
scripts/preview.sh seed > "$WORK/o16.out" 2> "$WORK/o16.err" || { ok=1; WHY="$WHY [seed exit]"; }
cat "$WORK/o16.out" "$WORK/o16.err" >> "$WORK/captured.txt"
NEW_PARENT="$(sql "select instance_id from dataset_instance where instance_name = 'Kokborok QA (seed)'")"
CHILD_PARENT="$(sql "select parent_instance_id from dataset_instance where instance_name = 'Kokborok QA, derived (seed)'")"
[ -n "$NEW_PARENT" ] && [ "$NEW_PARENT" != "$OLD_PARENT" ] || { ok=1; WHY="$WHY [the parent was not recreated with a new id: $OLD_PARENT -> $NEW_PARENT]"; }
[ "$CHILD_PARENT" = "$NEW_PARENT" ] || { ok=1; WHY="$WHY [the child points at $CHILD_PARENT, not at $NEW_PARENT]"; }
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify7.txt" 2>&1 || { ok=1; WHY="$WHY [verify: $(grep -v '^ok ' "$WORK/verify7.txt" | head -2 | tr '\n' '|')]"; }
[ "$(dcounts)" = "13|1441|12" ] || { ok=1; WHY="$WHY [counts $(dcounts)]"; }
[ "$(pcounts)" = "14|319|333" ] || { ok=1; WHY="$WHY [the two projects were not rebuilt with their work: $(pcounts)]"; }
finish "16 a rerun re-points the derived dataset at a recreated parent" $ok "parent $OLD_PARENT -> $NEW_PARENT, the child follows, the two projects come back with their work (14|319|333), verify OK, 13|1441|12 $WHY"

# 17: when the upload task raises, the whole run is rolled back: nothing created, nothing uploaded, nothing logged (a
# mutated copy of the seed gives the LAST dataset a domain the model refuses: validate_datasets does not look at it)
ok=0
WHY=""
pdelete "Neighbour project (seed)"
sdelete "Speech placeholders (seed)"
sdelete "Neighbour sentences (seed)"
BEFORE17="$(dcounts)"
PBEFORE17="$(pcounts)"
NEXT_ID_BEFORE="$(sql "select last_value from dataset_instance_instance_id_seq")"
mkdir -p "$WORK/mut17"
cp scripts/seed/seed_preview.py scripts/seed/seed_rows.py scripts/seed/work_rows.py scripts/seed/seed_work.py scripts/seed/backend_calls.py scripts/seed/accounts.json "$WORK/mut17/"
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
[ "$(pcounts)" = "$PBEFORE17" ] || { ok=1; WHY="$WHY [projects, tasks or annotations changed: $PBEFORE17 -> $(pcounts)]"; }
[ "$(sql "select count(*) from dataset_instance where instance_name in ('Speech placeholders (seed)', 'Neighbour sentences (seed)')")" = 0 ] || { ok=1; WHY="$WHY [a deleted dataset was recreated]"; }
NEXT_ID_AFTER="$(sql "select last_value from dataset_instance_instance_id_seq")"
scripts/preview.sh seed > "$WORK/o17b.out" 2> "$WORK/o17b.err" || { ok=1; WHY="$WHY [the real rerun failed]"; }
[ "$(dcounts)" = "13|1441|12" ] || { ok=1; WHY="$WHY [after the real rerun: $(dcounts)]"; }
[ "$(pcounts)" = "14|319|333" ] || { ok=1; WHY="$WHY [after the real rerun the work is $(pcounts)]"; }
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify8.txt" 2>&1 || { ok=1; WHY="$WHY [verify]"; }
finish "17 a failing upload rolls the whole run back (sequence ${NEXT_ID_BEFORE} -> ${NEXT_ID_AFTER}: ids are not rolled back)" $ok "exit 1, 'seed failed: DatasetUploadError', dataset and work counts unchanged, neither deleted dataset nor the deleted project recreated, then a real rerun restores 13|1441|12 and 14|319|333 $WHY"

# 18: each role sees the projects it should, and the work is in them (the plan's table "Who sees which projects")
ok=0
WHY=""
T_QA="Kokborok QA review (seed)"; T_TR="English to Kokborok translation (seed)"; T_AU="Text audit with super-check (seed)"
T_SUM="Kokborok summaries, draft (seed)"; T_BN="Bengali to Khas Bangla (seed)"; T_DI="Bengali dialect drafts (seed)"
T_CX="Contextual translation (seed)"; T_CO="Kokborok sentence collection (seed)"; T_AR="Archived project (seed)"
T_NU="Fully assigned project (seed)"; T_SI="English to Kokborok similarity (seed)"; T_OC="OCR segment categorisation (seed)"
T_NB="Neighbour project (seed)"; T_ED="Edge-case text audit (seed)"
list_of() { # <account>: HTTP status of the project list, the titles in $WORK/body.json
  get "$(token "$1")" /projects/projects_list/optimized/
}
for pair in \
  "owner|$(joined "$T_QA" "$T_TR" "$T_AU" "$T_SUM" "$T_BN" "$T_DI" "$T_CX" "$T_CO" "$T_AR" "$T_NU" "$T_SI" "$T_OC" "$T_ED" "$T_NB")" \
  "owner_plain|$(joined "$T_QA" "$T_TR" "$T_AU" "$T_SUM" "$T_BN" "$T_DI" "$T_CX" "$T_CO" "$T_AR" "$T_NU" "$T_SI" "$T_OC" "$T_ED")" \
  "manager|$(joined "$T_QA" "$T_TR" "$T_AU" "$T_SUM" "$T_CO" "$T_AR" "$T_NU" "$T_SI" "$T_ED")" \
  "annotator|$(joined "$T_QA" "$T_TR" "$T_AU" "$T_BN" "$T_DI" "$T_CO" "$T_NU" "$T_SI" "$T_OC" "$T_ED")" \
  "reviewer|$(joined "$T_QA" "$T_TR" "$T_AU" "$T_CX")" \
  "superchecker|$T_AU" \
  "frozen|$T_QA" \
  "photo|$T_SI" \
  "neighbour_owner|$T_NB" \
  "nolang|" \
  "unverified|"; do
  who="${pair%%|*}"
  want "$who project list status" "$(list_of "$who")" 200
  want "$who projects" "$(names)" "${pair#*|}"
done
want "admin project list (K-57)" "$(list_of admin)" 400
# a project's own page: the paging edges and the stage
OWNER_T="$(token owner)"
want "owner reads the fully assigned project" "$(get "$OWNER_T" "/projects/$(manifest projects no-unassigned)/")" 200
want "fully assigned: nothing left to pull" "$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["unassigned_task_count"])' "$WORK/body.json")" 0
want "owner reads the translation project" "$(get "$OWNER_T" "/projects/$(manifest projects translation-review)/")" 200
want "translation project: stage 2, published" "$(python3 -I -c 'import json, sys; d = json.load(open(sys.argv[1])); print(d["project_stage"], d["is_published"])' "$WORK/body.json")" "2 True"
want "owner reads the QA project" "$(get "$OWNER_T" "/projects/$(manifest projects qa-published)/")" 200
want "QA project: 10 unassigned tasks, one frozen member" "$(python3 -I -c 'import json, sys; d = json.load(open(sys.argv[1])); print(d["unassigned_task_count"], [u["username"] for u in d["frozen_users"]])' "$WORK/body.json")" "10 ['frozen']"
# the annotator's task list and the profile's bookmarks
ANNOTATOR_T="$(token annotator)"
want "annotator's draft tasks status" "$(get "$ANNOTATOR_T" "/task/?project_id=$(manifest projects qa-published)&annotation_status=%5B%22draft%22%5D")" 200
want "annotator's draft tasks in the QA project" "$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["total_count"])' "$WORK/body.json")" 5
want "annotator's labeled tasks in the QA project" "$(get "$ANNOTATOR_T" "/task/?project_id=$(manifest projects qa-published)&annotation_status=%5B%22labeled%22%5D" > /dev/null; python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["total_count"])' "$WORK/body.json")" 20
want "owner's bookmarks status" "$(get "$OWNER_T" /projects/user-projects/)" 200
want "owner's bookmarks" "$(names)" "$(joined "$T_QA" "$T_TR")"
want "annotator's bookmarks" "$(get "$ANNOTATOR_T" /projects/user-projects/ > /dev/null; names)" "$T_QA"
want "nolang's bookmarks" "$(get "$(token nolang)" /projects/user-projects/ > /dev/null; names)" ""
# analytics over the seeded range: the annotator's own labeled tasks (20 + 48 + 30 + 8 + 7 + 4 + 1 + 2 = 120, exported ones included)
ANNOTATOR_ID="$(manifest users annotator)"
want "annotator's analytics status" "$(post "$ANNOTATOR_T" /users/user_analytics/ "{\"user_id\":$ANNOTATOR_ID,\"start_date\":\"2026-08-01\",\"end_date\":\"2026-12-12\",\"project_type\":\"all\",\"reports_type\":\"annotation\"}")" 200
want "annotator's annotated tasks in the seeded range" "$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["total_summary"][0]["Annotated Tasks"])' "$WORK/body.json")" 120
want "the months before the work started hold nothing" "$(post "$ANNOTATOR_T" /users/user_analytics/ "{\"user_id\":$ANNOTATOR_ID,\"start_date\":\"2026-01-01\",\"end_date\":\"2026-07-31\",\"project_type\":\"all\",\"reports_type\":\"annotation\"}" > /dev/null; python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["total_summary"][0]["Annotated Tasks"])' "$WORK/body.json")" 0
finish "18 each role sees the projects it should, and the work is in them" $ok "$WHY"

# 19: the seed stays fast (it makes about 320 view calls, not 3 seconds of inserts)
ok=0
[ "$FIRST_MS" -lt 60000 ] || ok=1
[ "$SECOND_MS" -lt 30000 ] || ok=1
finish "19 the seed stays fast (first ${FIRST_MS} ms under 60000, rerun ${SECOND_MS} ms under 30000)" $ok "first run under 60 s, rerun under 30 s"

# 20: a seed that fails AFTER the whole work (a mutated copy raises after the dates, the last statement of the transaction) writes
# nothing: no project, task, annotation, notification or bookmark, and a clean rerun builds everything. The projects that can be
# deleted (K-70: those without reviews) go first, so the mutated run has the work to build and to roll back.
ok=0
WHY=""
C exec -T web python manage.py shell -c "from projects.models import Project; Project.objects.exclude(title__in=['English to Kokborok translation (seed)', 'Text audit with super-check (seed)']).delete()" < /dev/null > /dev/null 2>&1
wsnap() { sql 'select (select count(*) from projects_project), (select count(*) from tasks_task), (select count(*) from tasks_annotation), (select count(*) from notifications_notification), (select count(*) from notifications_notification_reciever_user_id), (select count(*) from projects_projectbookmark), (select count(*) from tasks_task_annotation_users), (select count(*) from projects_project_annotators), (select count(*) from projects_projecttaskrequestlock), (select count(*) from users_customperiodictask), (select count(*) from django_celery_beat_periodictask), (select count(*) from notifications_notification where seen_json is not null)'; }
BEFORE20="$(wsnap)"
[ "$(pcounts)" = "2|131|198" ] || { ok=1; WHY="$WHY [after the deletes: $(pcounts)]"; }
mkdir -p "$WORK/mut20"
cp scripts/seed/seed_preview.py scripts/seed/seed_rows.py scripts/seed/work_rows.py scripts/seed/seed_work.py scripts/seed/backend_calls.py scripts/seed/accounts.json "$WORK/mut20/"
python3 -I - "$WORK/mut20/seed_preview.py" << 'PY'
import sys
path = sys.argv[1]
text = open(path, encoding="utf-8").read()
old = '        seed_work.fix_work_dates(work["projects"])\n'
assert old in text, "the date step changed: update this test"
open(path, "w", encoding="utf-8").write(text.replace(old, old + '        raise RuntimeError("after the work")\n', 1))
PY
WEB="$(C ps -q web)"
docker exec "$WEB" rm -rf /tmp/mut20
docker cp "$WORK/mut20" "$WEB:/tmp/mut20" > /dev/null
C exec -T web python manage.py shell -c "import runpy; runpy.run_path('/tmp/mut20/seed_preview.py', run_name='__main__')" < "$ACC" > "$WORK/o20.out" 2> "$WORK/o20.err"
rc=$?
docker exec "$WEB" rm -rf /tmp/mut20
cat "$WORK/o20.out" "$WORK/o20.err" >> "$WORK/captured.txt"
[ "$rc" -eq 1 ] || { ok=1; WHY="$WHY [exit $rc, want 1]"; }
grep -qF "seed failed: RuntimeError: after the work" "$WORK/o20.err" || { ok=1; WHY="$WHY [no 'seed failed: RuntimeError': $(tail -2 "$WORK/o20.err" | tr '\n' ' ')]"; }
grep -q "^SEED OK" "$WORK/o20.out" && { ok=1; WHY="$WHY [it printed SEED OK]"; }
[ "$(wsnap)" = "$BEFORE20" ] || { ok=1; WHY="$WHY [something was written: $BEFORE20 -> $(wsnap)]"; }
scripts/preview.sh seed > "$WORK/o20b.out" 2> "$WORK/o20b.err" || { ok=1; WHY="$WHY [the real rerun failed]"; }
[ "$(pcounts)" = "14|319|333" ] || { ok=1; WHY="$WHY [after the real rerun: $(pcounts)]"; }
C exec -T web python manage.py shell -c "$RUN_VERIFY" < /dev/null > "$WORK/verify9.txt" 2>&1 || { ok=1; WHY="$WHY [verify: $(grep -v '^ok ' "$WORK/verify9.txt" | head -2 | tr '\n' '|')]"; }
finish "20 a seed that fails after the whole work writes nothing, and a rerun builds it" $ok "exit 1, 'seed failed: RuntimeError', projects, tasks, annotations, notifications, bookmarks, assignments and locks unchanged ($BEFORE20), then a real rerun restores 14|319|333 and verify passes $WHY"

# 21: the bell and the scheduled mails after the loops of cases 12-20: a project that was deleted and made again leaves its old
# notifications behind (they are the backend's, nothing removes them), so the lists are counted over the notifications of the
# projects that exist now (the manifest's ids), as verify_seed.py does; no schedule was made twice, no mail was sent
ok=0
WHY=""
live_notes() { python3 -I -c 'import json, re, sys
live = set(json.load(open(sys.argv[1]))["projects"].values())
d = json.load(open(sys.argv[2]))
d = d if isinstance(d, list) else []
found = [re.match(r"/projects/([0-9]+)", n["on_click"] or "") for n in d]
print(sum(1 for f in found if f and int(f.group(1)) in live))' "$STATE/manifest.json" "$WORK/body.json"; }
for entry in "owner 50 10" "annotator 28 3" "reviewer 12 2" "manager 23 1" "photo 1 1" "frozen 3 3" "neighbour_owner 2 2" "superchecker 2 0" "admin 0 0" "nolang 0 0"; do
  set -- $entry
  t="$(token "$1")"
  want "$1 notifications of the projects that exist" "$(get "$t" /notifications/ > /dev/null; live_notes)" "$2"
  want "$1 unread ones" "$(get "$t" "/notifications/?seen=False" > /dev/null; live_notes)" "$3"
done
set -- x
want "three schedules, three periodic tasks (no schedule was made twice)" "$(sql 'select (select count(*) from users_customperiodictask), (select count(*) from django_celery_beat_periodictask)')" "3|3"
want "Mailpit is still empty" "$(curl -s "$MAIL/api/v1/messages" | grep -c '"total":0')" 1
finish "21 the bell and the scheduled mails survive the loops: 50 and 10 for the owner, three schedules, no mail" $ok "$WHY"

echo "timing: first seed ${FIRST_MS} ms, second ${SECOND_MS} ms (both include docker compose and Django start-up)"
echo "PASS $PASSED/$TOTAL"
[ "$PASSED" -eq "$TOTAL" ] || exit 1
exit 0
