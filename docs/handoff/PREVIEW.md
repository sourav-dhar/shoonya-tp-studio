# Phase 3 preview guide

One command brings up the backend in Docker, migrates, seeds throwaway data and logins and starts the frontend. The
owner and every agent preview each task this way. Status: the stack, `up`/`down`/`status`/`logs`/`accounts`, `--reset`,
`--build` and `--no-frontend` exist since task **3.0-2a**; the seed (two organisations, 15 users, the invite and the
join request, five workspaces), `seed`, `--no-seed` and the per-account logins since **3.0-3a**; `--bundle`, `--pr` and
`--ci-env` arrive with **3.0-2b**; the twelve datasets and their 1,433 rows with **3.0-3a2**; the projects, tasks,
annotations, notifications and scheduled mails with **3.0-3b** (parts below marked with that id describe what it will
deliver). Everything here is
local and throwaway: no value in it is used on the live server, and nothing here talks to it.

## Which backend runs

The preview builds the backend from a **separate clone**, checked out detached at the sha in `ops/ci/core-ref`
(the same version CI's `e2e-real` and the fixture recorder use; P-12; D14 decided 2026-12-19: option A, a pinned
sha). It never builds from, mounts or changes the owner's own backend checkout.

- **Clone location.** Default `<main checkout of this repository>/../backend-preview`, shared by every worktree of this
  repository (`git rev-parse --git-common-dir` finds the main checkout). `CORE_DIR=<path>` overrides it. It must be a
  clone of the backend fork (its `origin` must equal `PREVIEW_CORE_URL`) and never a working checkout (a directory
  named like the owner's working checkout is refused, exit 3). Two previews at the same time need different `CORE_DIR`,
  `PREVIEW_PROJECT` (it must start with `shoonya-preview`: the script refuses other names, because `up --reset` runs
  `docker compose down -v` on that project, exit 2) and `PREVIEW_*_PORT` values.
  `scripts/preview.sh up` creates the clone on first use (about 35 s, 135 MB), fetches and checks out the pin on every
  run. If the clone has local changes it stops (exit 7): it is a throwaway clone, discard them.
- **Stale image.** The backend image `shoonya-core:preview` carries the sha it was built from as the label
  `org.shoonya.core-sha`. `up` rebuilds it automatically when the label differs from the pin; `--build` forces it.
- **A database from a newer backend.** `.state/core-sha` records the sha the preview database was last migrated with.
  If the pin is not a descendant of it (the pin went backwards, or to another branch) `up` stops with exit 8: run
  `scripts/preview.sh up --reset` (deletes the preview database). A pin that moved forward simply migrates.
- **Bumping the pin** is its own small PR (change `ops/ci/core-ref` to a backend `master` sha whose `backend-tests`
  check is green, re-record the fixtures from 3.0-4b on). A backend merge does not reach the preview until then.

## Prerequisites

- Docker Desktop running (`open -a Docker`) with Docker Compose 2.17 or newer (`up -d --wait --wait-timeout` needs it; check with `docker compose version`), with at least 4 GB for its VM (the stack uses about 0.65 GiB idle) and
  about 3 GB of disk for the backend image (2.76 GB, arm64 or amd64 as the Mac) plus the clone.
- Network the first time: the clone, the base image `python:3.7` (about 1 GB), the Python packages and the nltk `punkt`
  data of the image build (K-56), and the three small public images (`postgres:11`, `redis:7-alpine`, Mailpit).
- Node 22 and `npm ci --legacy-peer-deps` done in this repository (the dev server runs from it).
- Free ports 8010 (API), 3010 (web), 8025 (mail), all published on `127.0.0.1` only. The older manual local stack uses
  8001, 3100 and the backend's `docker-compose-local.yml`: the preview never touches it (`DECISIONS.md` P-1); never
  stop or reset it.

## Commands

| Command | What it does | Since |
|---|---|---|
| `scripts/preview.sh up` | prepare the clone at the pin, build the image if needed, start db, redis, mailpit (compose project `shoonya-preview`), migrate, start web and celery (the worker consumes the `default`, `functions` and `reports` queues: K-40), wait for health, seed the database (3.0-3a; before it: create the bootstrap login), start the dev server, print the URLs and the logins | 3.0-2a, 3.0-3a |
| `scripts/preview.sh up --reset` | delete the preview database volume first (and the logins, the manifest and the seed log: new passwords and a clean id sequence), then everything above | 3.0-2a |
| `scripts/preview.sh up --no-seed` | no seed: only the bootstrap login of 3.0-2a (a role-5 superuser without an organisation); for debugging the backend alone and for the seed's own Docker test | 3.0-3a |
| `scripts/preview.sh up --build` | rebuild the backend image even when its label matches the pin | 3.0-2a |
| `scripts/preview.sh up --no-frontend` | backend only (no dev server: saves about 2 GB of RAM) | 3.0-2a |
| `scripts/preview.sh status` / `logs [service]` | containers, dev server state, pin; last 200 lines of a compose service (`logs frontend`: the dev server; the service name must match `[a-z][a-z0-9_-]*`) | 3.0-2a |
| `scripts/preview.sh accounts` | print the logins: role, key, address, password (`(no login)` for `invited` and `requested`), what each shows | 3.0-2a, 3.0-3a |
| `scripts/preview.sh seed` | run only the seed again on the running stack (needs `up` first): creates what is missing, keeps every password that still works, puts a missing seeded workspace membership back, deletes and changes nothing else; prints `SEED OK (<n> created, <m> already there)` | 3.0-3a |
| `scripts/preview.sh down` | stop the dev server and the containers; the database volume is kept | 3.0-2a |
| `scripts/preview.sh up --ci-env` | run the backend as CI does (`ENV=ci`, DEBUG off); used when recording fixtures | 3.0-2b |
| `scripts/preview.sh up --bundle <dir>` | serve a built bundle instead of the dev server | 3.0-2b |
| `scripts/preview.sh up --pr <n>` | download the `preview-bundle` of PR `<n>`'s newest **successful** CI run and serve it (what the owner uses to check a PR) | 3.0-2b |

URLs: app `http://localhost:3010`, API `http://localhost:8010`, mail (Mailpit) `http://localhost:8025`. Environment
variables: `CORE_DIR`, `PREVIEW_CORE_URL`, `PREVIEW_PROJECT`, `PREVIEW_API_PORT`, `PREVIEW_WEB_PORT`,
`PREVIEW_MAIL_PORT`, `PREVIEW_HEALTH_TIMEOUT` (180 s), `PREVIEW_WEB_TIMEOUT` (240 s), `PREVIEW_DRY_RUN=1` (prints the
state-changing commands instead of running them: how CI tests the script without Docker). Mail links use the default
ports (`ops/preview/preview.env`): with other ports only the links inside mails are wrong.

Exit codes: 0 ok; 2 usage, or `ops/ci/core-ref` is not one 40-character lowercase sha; 3 the clone is missing and cannot
be created, or the pinned sha cannot be fetched; 4 Docker is not running; 5 a port is taken by something that is not
this preview; 6 a timeout or a failed compose step (the last 50 lines of the web log are shown); 7 the backend clone
has local changes; 8 the database was migrated by a newer backend (needs `--reset`); 9 the bootstrap login was refused
(`--no-seed`; its guards, including the database identity check, are listed below); 10 the seed refused or failed (its
own message is shown and `.state/seed.log` holds the output; the seed's exit 6, a user outside
`@preview.shoonya.invalid`, adds the advice to run `up --reset`; the seed's guards: 3 `SHOONYA_PREVIEW` is not 1, 4 `ENV`
is not `dev` or `ci`, 5 production settings or a database that is not the preview's, 6 a user outside the domain,
7 its own data is inconsistent, 2 the accounts file on stdin is missing or lacks a password);
1 nothing to show (`logs frontend` before a dev server ran, `accounts` before the first `up`).

## `--no-seed`: the bootstrap login (3.0-2a)

`up --no-seed` creates one throwaway account through the guarded `ops/preview/bootstrap.py` (P-46):
`bootstrap@preview.shoonya.invalid`, role 5, superuser, **no organisation**. It is also the account of a database made
by 3.0-2a: `up` without `--reset` keeps it next to the seeded users (the seed never creates or changes it, P-50), and
`up --reset` once gives the ids the manifest promises. Its password is random, generated per database, and lives only
in the git-ignored `ops/preview/.state/accounts.local.json` (mode 600), like the seeded logins; `up` prints it and
`scripts/preview.sh accounts` prints it again. Log in at `http://localhost:3010` ("Log in" on the landing page): you
land on an empty Projects page (the table says "No records"). Both the bootstrap script and the seed refuse to run
unless the container is a preview container (`SHOONYA_PREVIEW=1`), `ENV` is `dev` or `ci`, production security is off,
the database is the preview's (host `db`, user `preview`, name `main`: the live compose file also names its database
host `db` and `main` is not distinctive, so the database user, which differs there, is what tells the preview apart, P-51) and every user in the database is on `@preview.shoonya.invalid`.

The dev server is started with `REACT_APP_BASE_URL` and `REACT_APP_APIGW_BASE_URL` both set to the preview API
(`src/config/config.js` reads both), so a value in your shell or in `.env.local` cannot send requests, or the
throwaway token, to another host. Ctrl-C during `up` does not stop a dev server that is already running: stop it with
`scripts/preview.sh down` (`frontend.pid` holds the pid and the process start time; `down` only kills the process it
started). The image tags `postgres:11` and `redis:7-alpine` are mutable and old; only Mailpit is pinned by digest (the
database files are throwaway, so a newer patch release is harmless).

**With `--no-seed` the bootstrap login has no organisation**, so pages that need one are expected to
fail: Organization settings (`OrganizationSettings.jsx:17-18`) and the Progress and Performance analytics pages
(`ProgressAnalytics.jsx:354`, `PerformanceAnalytics.jsx:199`) throw. Do not report them as phase 3 regressions.

## Measured (2026-12-19, Apple silicon Mac, Docker Desktop 29.9.3, VM 7.75 GiB; backend `7b3bcb30`)

| What | Value |
|---|---|
| First clone of the backend | 35 s, 135 MB |
| Backend image | 2.76 GB; cold build (`--no-cache`, base image already pulled): 143 s on a fast network (pip 105 s; 406 s with pip at 355 s on a slow one, the same week); warm build (layers cached): a few seconds |
| `up` with image and clone present, new database (`--reset`) | 17 s to the summary without the dev server (migrations 5 s, web and celery healthy 6 s) |
| `up` again (nothing changed) | 6 s |
| Dev server | compiled in about 20 s with a warm `node_modules/.cache` (cold: 60-120 s); the whole `up --build` with warm layers, from the command to the summary: 38 s |
| The seed (3.0-3a), `scripts/preview.sh seed` on a running stack | first run 3.2 s, rerun 2.6 s, measured from the shell command to its end (docker compose exec, Django start-up and about 1.2 s of password hashing; 23 objects, 0 created on the rerun); `up --reset` with the dev server, image and clone present, from the command to the summary: 70 s |
| Memory, idle stack (Docker VM) | web 282 MiB, celery 272 MiB, db 54 MiB, mailpit 9 MiB, redis 12 MiB: about 630 MiB |
| Memory, dev server (host) | about 2.0 GB resident |

## Other stacks on this machine

Other tools and agents run their own compose projects on the same Docker. The preview uses only the project
`shoonya-preview` (containers `shoonya-preview-<service>-1`, volume `shoonya-preview_pgdata`, network
`shoonya-preview_default`) and ports 8010, 3010, 8025; it never stops, prunes or removes anything outside that
project and checks the ports before it starts anything (exit 5 names the one that is taken). Our own running stack is
not a clash. A second preview needs another `PREVIEW_PROJECT`, other `PREVIEW_*_PORT` values and another `CORE_DIR`.
On an 8 GB Mac stop other stacks first, or use `--no-frontend`.

## Accounts (seed 3.0-3a)

`scripts/preview.sh up` prints them and `scripts/preview.sh accounts` prints them again: role, key, address, password,
note. Addresses are `<key>@preview.shoonya.invalid`. The committed catalogue is `scripts/seed/accounts.json` (no
passwords; P-49); the passwords are random (`pv-` and 24 characters), generated once per database into the git-ignored
`ops/preview/.state/accounts.local.json` (mode 600), passed to the seed on stdin and never printed by it. They change
on `up --reset` (CI generates its own in the job). Never create these accounts on a live server. Only `owner` is a
superuser (like the live owner, P-53). `invited` and `requested` have no password (`(no login)`): the login does not
check `has_accepted_invite` (K-59), so the seed gives `invited` an unusable password.

| Key | Role | Organisation | What it shows today (3.0-3a, 3.0-3a2) |
|---|---|---|---|
| `neighbour_owner` | 5 Organisation owner | Neighbour organisation (seed) | creator of the second organisation (user and organisation id 1 on a fresh database); owner of "Neighbour workspace (seed)"; the other organisation's members list holds only itself; Datasets lists 1: "Neighbour sentences (seed)" |
| `owner` | 5, **superuser** | Shoonya TP preview (seed) | creator of the main organisation; member of the four main workspaces; the Organization page lists 4 workspaces and 14 members and, under Invites, "Invited Users" `invited` and `requested` and "Manager Suggestions" `requested`; Admin lists every user of both organisations and the project and dataset lists every organisation's (K-58); Datasets lists all 12 (11 of its own organisation and "Neighbour sentences (seed)"); the role-5 account of the screenshots |
| `owner_plain` | 5 | main | a plain owner (not creator, not superuser): the same 4 workspaces, 14 members and invites, and nothing of the neighbour anywhere (Datasets lists 11); the account for "never sees another organisation" |
| `admin` | 6 Admin, not a superuser | main | the Organization page and its Members list work (14); the workspace list shows "No records" (the API answers 403), the project list shows "No records" (400 "Please Login!"), the dataset list is refused (403) and Manager Suggestions shows "No records" (403): the screens swallow the errors (K-57), real backend behaviour, not a regression |
| `manager` | 4 Workspace manager | main | manages "Kokborok text (seed)"; the Workspaces page lists only it; may read the organisation's 14 users but not the pending users; Datasets lists 3: "Kokborok sentences (seed)" and "Kokborok QA (seed)" (it was added to them) and "Bengali sentences (seed)" (public to managers); the dataset page's items are refused (403: item lists are for organisation owners) |
| `annotator` | 1 | main | languages Kokborok, Bengali, Khas Bangla; member of Kokborok text and Bengali text; the workspace list is refused (403, "No records"), so is the dataset list (403) |
| `reviewer` | 2 | main | languages Kokborok, English; member of Kokborok text and Bengali text |
| `superchecker` | 3 | main | language Kokborok; member of Kokborok text |
| `frozen` | 1 | main | frozen in Kokborok text (a member, listed under frozen users) |
| `inactive` | 1 | main | the login answers "User is inactive." and stays on the landing page |
| `unverified` | 1 | main | a pending e-mail change to `unverified-new@preview.shoonya.invalid`, with both codes the real flow sets (`old_email_update_code` `seedoldcode01`, `new_email_verification_code` `seednewcode01`, throwaway): `POST /users/account/verify_email_updation/` with those two codes answers 200 and changes the address (a real test checks it, then restores the row); `GET /users/account/me/fetch/` returns `unverified_email`, but no screen shows it today (K-60) |
| `nolang` | 1 | main | no languages, member of nothing (empty states; target of add-member flows) |
| `photo` | 1 | main | profile photo `<frontend>/logo192.png` (the React logo: the frontend serves it) |
| `invited` | 1 | main | an invite that was not accepted (invite code `seedinvite0001`); listed under Invites > Invited Users (K-61); no password |
| `requested` | 1 | main | a join request awaiting approval (`is_approved` false, invited by `manager`); listed under Invites > Invited Users and Manager Suggestions (the pending-users list, with Approve and Reject; K-61); no password |

What the real API answers per role (checked by `npm run test:seed-real`, case 10, and in the browser): `GET /workspaces/`:
`owner` and `owner_plain` 4 workspaces (a superuser sees only its own organisation's here), `manager` 1,
`neighbour_owner` 1, roles 1-3 and 6 refused (403); `GET /organizations/<main id>/users/`: 14 users for `owner`,
`owner_plain`, `admin` and `manager`, none of the neighbour; 403 for roles 1-3; 404 for `neighbour_owner`;
`GET /users/invite/pending_users/?organisation_id=<main id>`: `requested` for `owner` and `owner_plain`, 403 for everyone
else of the main organisation; `GET /data/instances/` (case 10 too): `owner` 12 (a superuser sees every organisation's),
`owner_plain` 11, `manager` 3, `neighbour_owner` 1, roles 1-3 and `admin` 403; `POST /data/dataitems/get_data_items/`
for "English to Kokborok pairs (seed)": `count` 1,200 for `owner` and `owner_plain`, 403 for `manager`, 404 for
`neighbour_owner`; projects arrive with 3.0-3b (until then every projects list is empty, `admin` gets 400).

**The seed and an existing database.** `up` without `--reset` keeps whatever the database holds: a database from
3.0-2a keeps its bootstrap user next to the seeded ones (the neighbour then has user id 2, not 1); run `up --reset`
once for the ids the manifest promises. The seed never deletes anything and changes no seeded user, organisation or
workspace or dataset except for what a rerun does on purpose: it puts missing seeded workspace members and managers and
dataset users back and freezes the `frozen_users` again (it never removes anyone), it creates a dataset that is missing
again with a new id and uploads its rows (an existing derived dataset is pointed at its parent's current id: `parent_instance_id` is a plain integer, not a foreign key; rows are loaded only into an instance created in the same run, so a dataset
that exists is never topped up or changed, and the upload log keeps one entry per dataset), it fixes a password that no longer matches the accounts
file (a deleted `accounts.local.json` is regenerated with new passwords and the seed resets the database to match),
and it writes the fixed dates (`date_joined` and `activity_at` of every seeded user, the organisations' and workspaces'
`created_at`, the upload logs' `created_at`) again. It refuses at once when the database is not the preview's (see
"`--no-seed`" above for the guards; exit 10 from `preview.sh`).

## Seeded data (names end in "(seed)")

| Kind | Keys and what they are for | Delivered by |
|---|---|---|
| Organisations | "Shoonya TP preview (seed)" (`main`) and "Neighbour organisation (seed)" (`neighbour`, created first: id 1) | 3.0-3a |
| Workspaces | `kok-text` "Kokborok text (seed)" (manager `manager`, 7 members, `frozen` frozen, `public_analytics` on), `bengali-text` (3 members, off), `archived` (archived), `empty`, `neighbour` (other organisation, on); `owner` is a member of every main workspace; `public_analytics` is set explicitly (the model defaults it to on) | 3.0-3a |
| Invite and join request | `invited` (code `seedinvite0001`, never mailed) and `requested` | 3.0-3a |
| Datasets | `kok-sentences` "Kokborok sentences (seed)" (40, SentenceText; rows 1-20 Bengali-script syllable placeholders, 21-40 Latin; users `owner`, `manager`), `bn-sentences` (30, standard Bengali, public to managers), `en-kok-pairs` (1,200 TranslationPair: large pages; English to Kokborok), `bn-dialect-pairs` (28: Bengali to Khas Bangla, Sylheti, Noakhali, Chittagonian, Cumilla, Mymensingh, Dhakaiya, 4 rows each in that order), `kok-qa` (60 QuestionAnswer; rows 1-20 with a context passage; users `owner`, `manager`), `kok-qa-derived` (10, `parent_instance_id` is `kok-qa`), `kok-summaries` (20), `mixed-audit` (30 TextAudit: 5 Chakma-script rows, 5 with digits, 1 with U+FFFD, a 2,000-character row, 4 Hindi (Devanagari) rows, rows 29 and 30 an identical pair), `empty-sentences` (0: no upload, the task refuses an empty file), `speech` (5, URLs on `media.preview.shoonya.invalid`), `ocr-docs` (5, same host), `neighbour-sentences` (5, other organisation); 1,433 rows in all | 3.0-3a2 |
| Projects | `qa-published` (stage 1; labeled, draft, skipped, assigned and unassigned tasks), `translation-review` (stage 2; review states), `audit-supercheck` (stage 3; super-check states), `summaries-draft` (not published, no members), `bn-mono-translation`, `contextual`, `collection` (collection mode), `archived`, `no-unassigned` (pull disabled), `acoustic` (audio screen link), `ocr` (OCR screen link), `neighbour` (other organisation: must never appear for `owner_plain`; a superuser sees it, K-58) | 3.0-3b |

`ops/preview/.state/manifest.json` maps every key to its id (`seedVersion`, `anchor`, `org`, `users`, `workspaces`,
`datasets`, and `counts.dataItems` with the row count of each dataset; 3.0-3b adds the projects), for example
`/#/my-organization/<org.main>`. On a fresh database (after `up --reset`) the datasets have ids 1 to 12 in the order of
the table above.

**What the dataset rows are.** Synthetic and clearly fake, none of it real data and no copyrighted text: invented short
sentences in English and standard Bengali (eight each, same meaning and order, cycled), and syllable placeholders (they
look like text of the script, they are not words of any language) for Kokborok in Bengali and Latin script, the seven
Bengali dialects, Chakma and Hindi. Every text starts `[seed NNNN]` (the row number) and every row has
`metadata_json` `{"dataset": "<key>", "seed": true}`. Edge shapes the screens need: empty optional fields (`context` of
most sentences, `summary` of the last summary, `answer` of the last QA row, empty `machine_translation`), a text with
`& < > "` (`kok-sentences` row 37, `kok-qa` row 59, `en-kok-pairs` row 1000), a single 120-character and a
150-character token without spaces (`kok-sentences` row 38, `en-kok-pairs` row 1199), long texts (`kok-sentences` row
39, `kok-summaries` row 19, the 2,000-character `mixed-audit` row 12). No markup that would run is seeded. The Text
Audit "auto flags" of every `mixed-audit` row mention digits and, for non-Latin rows, Latin letters: they come from the
`[seed NNNN]` marker itself. The files are loaded through the backend's own upload task (the same code path as the
upload route: duplicate-file guard, advisory lock, upload log; the log names `seed-<key>.csv`), so uploading the same
CSV again is refused as "already uploaded" (a real test checks it). A manager gets 403 for dataset items (organisation
owners only): to look inside a dataset log in as `owner` or `owner_plain`.

**What the checks do not cover.** `verify_seed.py` compares only the main columns of each row (text, language, URLs;
the others are covered by the row counts and the `seed` mark), so a changed `domain`, `context` of a pair or
`metadata_json` beyond the mark is not named. A natural-key regression (a dataset found by another name or
organisation) is caught only by the Docker test (`npm run test:seed-real`, cases 7, 14, 16), not by the no-Docker tests:
3.0-5 should run it in CI. The structural test that the upload task sits behind the guards (`ast`) does not see an
`importlib` import before them; the recording fakes of the dataset app in `seed-guards.test.py` do. A failed upload
rolls the whole run back, but Postgres sequences are not rolled back: the next successful run gets higher ids (case 17
shows two ids lost), so ids 1 to 12 are promised only after `up --reset`. The exit-7 tripwire (`seed_rows.foreign_reference`)
refuses every URL scheme but http(s), `//host`, `www.`, userinfo, ports, IPv6 and non-ASCII hosts, `x@@y`, any host off
`preview.shoonya.invalid` (localhost too) and phone-like runs of 7 or more digits in every cell.
`ops/preview/.state/seed.log` holds the last seed run's output (mode 600; no password).

**Dates.** The seed is fixed: anchor 12 Dec 2026, 09:00 UTC; item `i` of a table is dated `(i * 7) % 120` days before it, and
nothing seeded is later than the anchor. Date-range pickers default to ranges relative to today: pick 15 Aug-12 Dec 2026
to see data. Screenshots and mocked tests fix the clock at 15 Dec 2026, 10:00 IST.

**Mail.** Every e-mail the backend sends (invites, e-mail change codes, reports) lands in Mailpit at
`http://localhost:8025`; nothing leaves the machine, and the seed itself sends none (Mailpit stays empty after `up`).
**Invite only `@preview.shoonya.invalid` addresses:** an invite creates a user, and a user outside that domain makes the
next seed refuse (exit 10; `up --reset` recovers).

## Walking a card's preview checklist

1. `scripts/preview.sh up --reset` (or, from 3.0-2b, `up --pr <n>` for a PR's bundle).
2. Log in as the accounts the card names; follow its checklist; compare with what it says you should see.
3. For widths, use the browser's device toolbar at 390 px and 360 px; for large text set the browser's default font
   size to 32 px.
4. Take the screenshots the PR needs; note anything odd in the session note.

## Troubleshooting

| Symptom | Fix |
|---|---|
| usage printed (exit 2) | an unknown command or option; the usage text lists them |
| "ops/ci/core-ref must hold one full 40-character sha" (exit 2) | the file must hold exactly one lowercase 40-character sha and a newline; a short sha or a branch name is refused |
| "PREVIEW_PROJECT must start with shoonya-preview" (exit 2) | unset `PREVIEW_PROJECT`, or name it `shoonya-preview-<something>`; the script never touches another compose project |
| "node_modules is missing" (exit 2) | `npm ci --legacy-peer-deps`, or `--no-frontend` |
| "the backend clone ... has origin ..., not ..." or "looks like a working checkout" (exit 3) | `CORE_DIR` points at something that is not a clone of the backend fork: remove it, or point `CORE_DIR` at a throwaway clone (or unset it) |
| "backend clone not found ... git clone failed" or "cannot fetch ..." (exit 3) | check the network; or set `CORE_DIR` to an existing clone of the backend fork |
| "start Docker Desktop" (exit 4) | `open -a Docker`, wait until it is running, retry |
| "port <n> is taken" (exit 5) | stop what uses it (`lsof -iTCP:<n> -sTCP:LISTEN`); never stop the older stack on 8001/3100 |
| health timeout or a failed compose step (exit 6) | the last 50 web log lines are printed; then `scripts/preview.sh logs web`; often a migration error after the pin changed: `up --reset` |
| the dev server did not answer (exit 6) | `scripts/preview.sh logs frontend`; `--no-frontend` debugs the backend alone |
| "the backend clone has local changes" (exit 7) | inspect the clone (`CORE_DIR`), discard the changes (`git -C <clone> checkout -- . && git -C <clone> clean -fd`); it is a throwaway clone |
| "the preview database was migrated by ..., which is not an ancestor of the pin" (exit 8) | the pin went backwards or sideways: `scripts/preview.sh up --reset` |
| "the bootstrap login was refused" (exit 9, `up --no-seed`) | the message names the guard: a user outside `@preview.shoonya.invalid` exists (usually an invite sent during a preview: `up --reset`; if it is a database you did not create with the preview, stop: it is not a preview database), the database is not the preview's (host `db`, user `preview`, name `main`), production security is on, `ENV` is not `dev` or `ci`, or the container is not a preview container |
| the first image build stalls for many minutes (K-56) | the image downloads the nltk `punkt` data from `raw.githubusercontent.com` while building: stop it (Ctrl-C), check the network, run `scripts/preview.sh up --build` again; a cold build takes about 7 minutes with a good network |
| a page answers 500 | `scripts/preview.sh logs web`, then add a row to `KNOWN-ISSUES.md` with the traceback's last line (Admin "Queued Tasks Status" always does: K-41) |
| "the seed did not complete (exit n)" (exit 10) | the seed's own message is printed above it and `ops/preview/.state/seed.log` holds the output: exit 3, 4 or 5 mean the container is not a preview container or the database is not the preview's (stop: never seed it); exit 6, a user outside `@preview.shoonya.invalid` (usually an invite sent during a preview): `scripts/preview.sh up --reset`; exit 7 a data error in `scripts/seed` (the account catalogue, the dataset tables or a row naming an address or URL off the preview domain); exit 2 the accounts file is damaged (delete `ops/preview/.state/accounts.local.json`, then `scripts/preview.sh up --reset`); exit 1 anything else (rolled back: nothing was written), often because the stack is not running: `scripts/preview.sh status` |
