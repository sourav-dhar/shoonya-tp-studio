# Phase 3 preview guide

One command brings up the backend in Docker, migrates, seeds throwaway data and logins and starts the frontend. The
owner and every agent preview each task this way. Status: the stack, `up`/`down`/`status`/`logs`/`accounts`, `--reset`,
`--build` and `--no-frontend` exist since task **3.0-2a**; the seed (two organisations, 15 users, the invite and the
join request, five workspaces), `seed`, `--no-seed` and the per-account logins since **3.0-3a**; `--bundle`, `--pr` and
`--ci-env` arrive with **3.0-2b**; the twelve datasets and their 1,433 rows with **3.0-3a2**; the 13 projects with their
members, 311 tasks, 325 annotations, reviews and super-checks (both send-back loops), an export, an archive, a frozen
member and 4 bookmarks with **3.0-3b**; the bell's own content (83 notifications of every type, read and unread, lists of 0,
1 and 50), three scheduled report mails, `enable_mail`, and the 13th dataset `edge-cases` (13 datasets, 1,441 rows) with its
project `edge-audit` (14 projects, 319 tasks, 333 annotations) with **3.0-3b2**. Everything here is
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
| `scripts/preview.sh up --ci-env` | run the backend as CI does: `ENV=ci`, DEBUG off, `ALLOWED_HOSTS` with `testserver` (the override `ops/ci/compose.ci.yml`, added to every compose call and to `scripts/seed/run-seed.sh`); the summary says `ENV ci` and `.state/env` records it, so `seed`, `logs`, `status` and `down` follow it. Not sticky: a plain `up` returns to `ENV dev` (compose recreates `web` and `celery` by itself). Fixture recording (3.0-4b) starts from `up --reset --ci-env` | 3.0-2b |
| `scripts/preview.sh up --bundle <dir>` | serve a production build (`npm run build:preview`, which calls `http://localhost:8010`) from `<dir>` (relative to where you stand) instead of the dev server, on `127.0.0.1:3010` only (`node_modules/.bin/serve`, about 0.1 GB instead of 2.6 GB). Refused (exit 2) unless `<dir>` holds `index.html` and a `static/js/main.*.js` that contains `"http://localhost:<API port>"`: a plain `npm run build` (calls port 8000) or an e2e bundle is not served. `up` replaces a running dev server by the bundle server and back; `status` says which runs. Not with `--no-frontend` | 3.0-2b |
| `scripts/preview.sh up --pr <n>` | download the `preview-bundle` of the **successful** `CI` run of PR `<n>`'s head commit and serve it like `--bundle` (what the owner uses to check a PR; see "Preview a pull request"). Needs `gh` logged in; only pull requests of this fork's own branches (a PR from another repository is refused); the run is selected by the PR's head commit. Run again, it reuses the download while the run is the same | 3.0-2b |

URLs: app `http://localhost:3010`, API `http://localhost:8010`, mail (Mailpit) `http://localhost:8025`. Environment
variables: `CORE_DIR`, `PREVIEW_CORE_URL`, `PREVIEW_PROJECT`, `PREVIEW_API_PORT`, `PREVIEW_WEB_PORT`,
`PREVIEW_MAIL_PORT`, `PREVIEW_HEALTH_TIMEOUT` (180 s), `PREVIEW_WEB_TIMEOUT` (240 s), `PREVIEW_DRY_RUN=1` (prints the
state-changing commands instead of running them: how CI tests the script without Docker). Mail links use the default
ports (`ops/preview/preview.env`): with other ports only the links inside mails are wrong.

Exit codes: 0 ok; 2 usage, `ops/ci/core-ref` is not one 40-character lowercase sha, or a bundle cannot be served (no
directory, no `index.html`, built for another API port) or a PR comes from another repository; 3 the clone is missing and cannot
be created, or the pinned sha cannot be fetched, or (`--pr`) the PR, its successful CI run or its bundle cannot be read or downloaded; 4 Docker is not running; 5 a port is taken by something that is not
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
| The seed with the work (3.0-3b), `scripts/preview.sh seed` | first run 5.5 to 7.1 s (52 objects: the 35 of before, 13 projects, 4 bookmarks; about 320 view calls as the seeded people), rerun 1.7 to 2.2 s; `up --reset` with the dev server 77 s (image and clone present) |
| The seed with the inbox (3.0-3b2) | 107 objects on a fresh database; first run 9.6 s (20.2 s in `test:seed-real` case 6 while another stack was running), rerun 2.6 to 8.5 s (variance with other stacks on the machine; every number is from the shell command to its end); `up --reset` with the dev server 86 s; web 277 MiB, celery 273 MiB |
| Memory, idle stack (Docker VM) | web 282 MiB, celery 272 MiB, db 54 MiB, mailpit 9 MiB, redis 12 MiB: about 630 MiB |
| Memory, dev server (host) | about 2.0 GB resident |
| `up --reset --ci-env --no-frontend` (3.0-2b, 2026-12-19) | 62 s to the summary with image and clone present; the seed ran with DEBUG off (`SEED OK (52 created, 0 already there)`); inside `web`: `DEBUG False`, `ALLOWED_HOSTS ['localhost', '127.0.0.1', 'web', 'testserver']`; health 401; `seed` again 4.6 s (`0 created, 52 already there`) |
| `up --pr <n>` (3.0-2b) | on a running stack (compose recreated `web` and `celery` from `ENV=ci` to `ENV=dev`, seed rerun, bundle server started): 30 s from the command to the summary; the same command again (`reusing the bundle of CI run <id>`): 13 s; the download itself: 11 MB, a few seconds; login as `owner` ended on `#/projects` with 0 page errors; the bundle server listens on `127.0.0.1:3010` only |
| `up --bundle build` after `npm run build:preview` (3.0-2b) | build 65 s; `up --bundle build` 14 s; a plain `up` afterwards stopped the bundle server and compiled the dev server in 33 s (the dev server now binds `127.0.0.1:3010`: K-73 resolved) |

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

| Key | Role | Organisation | What it shows today (3.0-3a, 3.0-3a2, 3.0-3b) |
|---|---|---|---|
| `neighbour_owner` | 5 Organisation owner | Neighbour organisation (seed) | creator of the second organisation (user and organisation id 1 on a fresh database); owner of "Neighbour workspace (seed)"; the other organisation's members list holds only itself; Datasets lists 1: "Neighbour sentences (seed)"; Projects lists 1: "Neighbour project (seed)" (5 tasks, 2 labeled by it; the hard-coded organisation id 1 of Task Analytics, D6, then shows these 2); 2 notifications, all unread |
| `owner` | 5, **superuser** | Shoonya TP preview (seed) | creator of the main organisation; member of the four main workspaces; the Organization page lists 4 workspaces and 14 members and, under Invites, "Invited Users" `invited` and `requested` and "Manager Suggestions" `requested`; Admin lists every user of both organisations and the project and dataset lists every organisation's (K-58); Datasets lists all 13 (12 of its own organisation and "Neighbour sentences (seed)"); the role-5 account of the screenshots; Projects lists all 14, including "Archived project (seed)", "Kokborok summaries, draft (seed)" (not published) and "Neighbour project (seed)" (K-58); bookmarks: "Kokborok QA review (seed)" and "English to Kokborok translation (seed)" (profile and project list); it is not a member of any project, so the views sent it nothing: its **50 notifications** (10 unread: the bell's badge shows 10) are made with the backend's own handler, every type (`publish_project` 9, `add_member` 9, the other four 8 each, `task_reject` included), with the views' titles and links (`/projects/<id>`, or `/projects/<id>/task/<id>` for `task_update` and `task_reject`); two scheduled report mails (weekly Monday "TranslationEditing", enabled; monthly day 1 "QuestionAnswerEditing", **Disabled**) in the profile's list, `enable_mail` on |
| `owner_plain` | 5 | main | a plain owner (not creator, not superuser): the same 4 workspaces, 14 members and invites, and nothing of the neighbour anywhere (Datasets lists 12); the account for "never sees another organisation"; Projects lists the 13 projects of its organisation, never "Neighbour project (seed)" |
| `admin` | 6 Admin, not a superuser | main | no notifications (an empty bell: the list of 0); the Organization page and its Members list work (14); the workspace list shows "No records" (the API answers 403), the project list shows "No records" (400 "Please Login!"), the dataset list is refused (403) and Manager Suggestions shows "No records" (403): the screens swallow the errors (K-57), real backend behaviour, not a regression |
| `manager` | 4 Workspace manager | main | manages "Kokborok text (seed)"; the Workspaces page lists only it; may read the organisation's 14 users but not the pending users; Datasets lists 3: "Kokborok sentences (seed)" and "Kokborok QA (seed)" (it was added to them) and "Bengali sentences (seed)" (public to managers); the dataset page's items are refused (403: item lists are for organisation owners); Projects lists the 9 of Kokborok text (qa-published, translation-review, audit-supercheck, summaries-draft, collection, archived, no-unassigned, similarity, edge-audit); it created "Kokborok sentence collection (seed)" (Created by: manager); 23 notifications (1 unread); one scheduled report mail (daily, workspace "Kokborok text (seed)", "TextAuditing", enabled), `enable_mail` on |
| `annotator` | 1 | main | languages Kokborok, Bengali, Khas Bangla; member of Kokborok text and Bengali text; the workspace list is refused (403, "No records"), so is the dataset list (403); Projects lists 10 (no archived, no draft); annotator of "Kokborok QA review (seed)" (40 assigned tasks: labeled 20 of which 5 exported, draft 5, skipped 3, unlabeled 12; 10 unassigned tasks left to pull; bookmarked), of "English to Kokborok translation (seed)" (60 tasks: 48 labeled, 2 sent back with the reviewer's notes, 5 draft, 5 unlabeled), of the audit project (30 labeled), of "Bengali to Khas Bangla" (10 pulled, 8 labeled), "Bengali dialect drafts" (28 pulled, one labeled row per dialect), "Fully assigned project (seed)" (10 tasks, none left to pull), "English to Kokborok similarity (seed)" (exactly 1 task), "OCR segment categorisation (seed)" (2 tasks), of "Edge-case text audit (seed)" (8 tasks: the right-to-left row and the 5,000-character row labeled, the other 6 left; Urdu is the project's source language) and of the empty collection project; 28 notifications (bell), 3 unread |
| `reviewer` | 2 | main | languages Kokborok, English; member of Kokborok text and Bengali text; Projects lists 4: reviewer of the translation project (50 review tasks: accepted, accepted with minor and major changes, sent back, draft, skipped, unreviewed) and of the audit project (30: 26 accepted, 2 rejected by the super-checker, 2 unreviewed; bookmarked), annotator of "Kokborok QA review (seed)" (10 pulled, 3 labeled) and of "Contextual translation (seed)" (11 tasks: a full page plus one row); 12 notifications, 2 unread |
| `superchecker` | 3 | main | language Kokborok; member of Kokborok text; Projects lists 1: the audit project, 28 super-check tasks (validated 12, validated with changes 5, rejected 2, unvalidated 6, draft 2, skipped 1); 2 notifications, none unread (all read) |
| `frozen` | 1 | main | frozen in Kokborok text (a member, listed under frozen users); Projects lists 1: "Kokborok QA review (seed)", where it is still an annotator and frozen (the backend does not stop a frozen annotator from pulling: K-69); 3 notifications, all unread |
| `inactive` | 1 | main | the login answers "User is inactive." and stays on the landing page |
| `unverified` | 1 | main | a pending e-mail change to `unverified-new@preview.shoonya.invalid`, with both codes the real flow sets (`old_email_update_code` `seedoldcode01`, `new_email_verification_code` `seednewcode01`, throwaway): `POST /users/account/verify_email_updation/` with those two codes answers 200 and changes the address (a real test checks it, then restores the row); `GET /users/account/me/fetch/` returns `unverified_email`, but no screen shows it today (K-60) |
| `nolang` | 1 | main | no languages, member of nothing (empty states; target of add-member flows); no membership: Projects shows "No records" (an empty list, 200); no notifications (the list of 0) |
| `photo` | 1 | main | profile photo `<frontend>/logo192.png` (the React logo: the frontend serves it); Projects lists 1: "English to Kokborok similarity (seed)" (added after publishing: one add-member notification); 1 notification, unread (a list of exactly 1) |
| `invited` | 1 | main | an invite that was not accepted (invite code `seedinvite0001`); listed under Invites > Invited Users (K-61); no password |
| `requested` | 1 | main | a join request awaiting approval (`is_approved` false, invited by `manager`); listed under Invites > Invited Users and Manager Suggestions (the pending-users list, with Approve and Reject; K-61); no password |

What the real API answers per role (checked by `npm run test:seed-real`, case 10, and in the browser): `GET /workspaces/`:
`owner` and `owner_plain` 4 workspaces (a superuser sees only its own organisation's here), `manager` 1,
`neighbour_owner` 1, roles 1-3 and 6 refused (403); `GET /organizations/<main id>/users/`: 14 users for `owner`,
`owner_plain`, `admin` and `manager`, none of the neighbour; 403 for roles 1-3; 404 for `neighbour_owner`;
`GET /users/invite/pending_users/?organisation_id=<main id>`: `requested` for `owner` and `owner_plain`, 403 for everyone
else of the main organisation; `GET /data/instances/` (case 10 too): `owner` 13 (a superuser sees every organisation's),
`owner_plain` 12, `manager` 3, `neighbour_owner` 1, roles 1-3 and `admin` 403; `POST /data/dataitems/get_data_items/`
for "English to Kokborok pairs (seed)": `count` 1,200 for `owner` and `owner_plain`, 403 for `manager`, 404 for
`neighbour_owner`. `GET /projects/projects_list/optimized/` (case 18; the work, 3.0-3b): `owner` 14 (a superuser sees the
neighbour's too, K-58), `owner_plain` 13, `manager` 9, `annotator` 10, `reviewer` 4, `superchecker`, `frozen`, `photo` and
`neighbour_owner` 1, `nolang` and `unverified` 0 (an empty list), `admin` 400 (K-57); `GET /projects/user-projects/`
(bookmarks): `owner` 2, `annotator` 1, `nolang` 0; `GET /task/?project_id=<qa-published>&annotation_status=["draft"]` as
`annotator` `total_count` 5 (labeled 20); `POST /users/user_analytics/` for `annotator`, 1 Aug-12 Dec 2026: 120 annotated tasks,
and none in the months before the work started. The bell (case 10, 3.0-3b2): `GET /notifications/` answers 50 items for `owner`,
28 `annotator`, 23 `manager`, 12 `reviewer`, 3 `frozen`, 2 `neighbour_owner` and `superchecker`, 1 `photo`, and
`{"message": "No notifications found"}` for `admin` and `nolang`; with `?seen=False`: `owner` 10, `annotator` 3, `reviewer` 2,
`manager` 1, `photo` 1, `frozen` 3, `neighbour_owner` 2, and the message for `superchecker`; `GET /users/<id>/get_scheduled_mails/`:
`owner` 2 (one "Disabled"), `manager` 1, 401 for `annotator`.

**The seed and an existing database.** `up` without `--reset` keeps whatever the database holds: a database from
3.0-2a keeps its bootstrap user next to the seeded ones (the neighbour then has user id 2, not 1); run `up --reset`
once for the ids the manifest promises. The seed never deletes anything and changes no seeded user, organisation or
workspace or dataset except for what a rerun does on purpose: it puts missing seeded workspace members and managers and
dataset users back and freezes the `frozen_users` again (it never removes anyone), it creates a dataset that is missing
again with a new id and uploads its rows (an existing derived dataset is pointed at its parent's current id: `parent_instance_id` is a plain integer, not a foreign key; rows are loaded only into an instance created in the same run, so a dataset
that exists is never topped up or changed, and the upload log keeps one entry per dataset), it creates a project that is missing (found by organisation and title) together with its members, tasks and annotations, and never touches a project that exists (the work of a project that exists is not repaired: `verify_seed.py` names the drift and `up --reset` restores it; a dataset that projects sample from cannot be deleted and brought back alone, because its tasks cascade with it), it puts a missing bookmark back, it fixes a password that no longer matches the accounts
file (a deleted `accounts.local.json` is regenerated with new passwords and the seed resets the database to match),
and it writes the fixed dates (`date_joined` and `activity_at` of every seeded user, the organisations' and workspaces'
`created_at`, the upload logs' `created_at`, and every date of the work) again. It refuses at once when the database is not the preview's (see
"`--no-seed`" above for the guards; exit 10 from `preview.sh`).

## Seeded data (names end in "(seed)")

| Kind | Keys and what they are for | Delivered by |
|---|---|---|
| Organisations | "Shoonya TP preview (seed)" (`main`) and "Neighbour organisation (seed)" (`neighbour`, created first: id 1) | 3.0-3a |
| Workspaces | `kok-text` "Kokborok text (seed)" (manager `manager`, 7 members, `frozen` frozen, `public_analytics` on), `bengali-text` (3 members, off), `archived` (archived), `empty`, `neighbour` (other organisation, on); `owner` is a member of every main workspace; `public_analytics` is set explicitly (the model defaults it to on) | 3.0-3a |
| Invite and join request | `invited` (code `seedinvite0001`, never mailed) and `requested` | 3.0-3a |
| Datasets | `kok-sentences` "Kokborok sentences (seed)" (40, SentenceText; rows 1-20 Bengali-script syllable placeholders, 21-40 Latin; users `owner`, `manager`), `bn-sentences` (30, standard Bengali, public to managers), `en-kok-pairs` (1,200 TranslationPair: large pages; English to Kokborok), `bn-dialect-pairs` (28: Bengali to Khas Bangla, Sylheti, Noakhali, Chittagonian, Cumilla, 4 rows each in that order, then the first two again), `kok-qa` (60 QuestionAnswer; rows 1-20 with a context passage; users `owner`, `manager`), `kok-qa-derived` (10, `parent_instance_id` is `kok-qa`), `kok-summaries` (20), `mixed-audit` (30 TextAudit: 5 Chakma-script rows, 5 with digits, 1 with U+FFFD, a 2,000-character row, 4 Hindi (Devanagari) rows, rows 29 and 30 an identical pair), `empty-sentences` (0: no upload, the task refuses an empty file), `speech` (5, URLs on `media.preview.shoonya.invalid`), `ocr-docs` (5, same host), `neighbour-sentences` (5, other organisation), `edge-cases` "Edge-case texts (seed)" (8 TextAudit rows, user `owner`: 1 Urdu-script placeholder syllables, right to left; 2 the same with a Latin word and digits (bidirectional text); 3 one 300-character word without a space; 4 a text of exactly 5,000 characters; 5 emoji joined with zero-width joiners and Bengali with zero-width non-joiners; 6 the literal text `<b>not bold</b> <script>not run</script>` (inert: the screens must show it as text; the one cell the "no markup" tests name as an exception, P-67); 7 leading and trailing spaces, a tab and two line breaks; 8 a right-to-left mark and a right-to-left override inside Latin text); 1,441 rows in all | 3.0-3a2, 3.0-3b2 |
| Projects (14) | `qa-published` "Kokborok QA review (seed)" (stage 1, published, 60 tasks; a member who was frozen after pulling 5 tasks, an export of 5 tasks, bookmarked), `translation-review` "English to Kokborok translation (seed)" (stage 2, 101 tasks: the 11-page edge; every review status and the send-back loop; description updated by the owner; bookmarked by `owner`), `audit-supercheck` "Text audit with super-check (seed)" (stage 3, 30 tasks; every super-check status and the rejection loop; bookmarked by `reviewer`), `summaries-draft` (not published, no members, 20 tasks), `bn-mono-translation` "Bengali to Khas Bangla (seed)" (30 tasks, target Khas Bangla), `dialect-editing` "Bengali dialect drafts (seed)" (28 tasks, one row per dialect annotated), `contextual` (11 tasks: one page and one row), `collection` "Kokborok sentence collection (seed)" (Collection mode, 0 tasks, created by `manager`), `archived` (10 tasks, archived), `no-unassigned` "Fully assigned project (seed)" (10 tasks, all pulled), `similarity` (exactly 1 task; `photo` added after publishing), `ocr` "OCR segment categorisation (seed)" (5 tasks, 2 pulled), `neighbour` (other organisation: must never appear for `owner_plain`; a superuser sees it, K-58), `edge-audit` "Edge-case text audit (seed)" (3.0-3b2: TextAuditing over `edge-cases`, source language Urdu, 8 tasks, rows 1 and 4 labeled by `annotator`). No audio project: its project types need a prediction user the preview cannot create (K-64). Batch projects sample disjoint rows of `en-kok-pairs` (1-101, 111-121, 201-210, 301; K-66). Paging edges: 0, 1, 8, 10, 11, 60, 101 tasks | 3.0-3b, 3.0-3b2 |
| Tasks and annotations | 319 tasks and 333 annotations (311 and 325 before `edge-audit`). Task statuses seeded: `incomplete`, `annotated`, `reviewed`, `super_checked`, `exported` (`freezed` is set by no code path). Annotation statuses seeded: all 13 (`unlabeled`, `labeled`, `skipped`, `draft`, `to_be_revised`, `unreviewed`, `accepted`, `accepted_with_minor_changes`, `accepted_with_major_changes`, `unvalidated`, `validated`, `validated_with_changes`, `rejected`). Exact numbers per project: `scripts/seed/work_rows.py` `EXPECTED` (the seed refuses the run when a created project differs, `verify_seed.py` checks again). Answers are the first choice and `[seed] answer <n>` texts; reviewers' "with changes" answers end in " (edited)"; notes start `[seed]` | 3.0-3b |
| Bookmarks (4) | `annotator` and `owner`: qa-published; `owner`: translation-review; `reviewer`: audit-supercheck | 3.0-3b |
| Notifications (what the views produced) | 33 on a fresh database: `add_member` 17, `publish_project` 13, `remove_member` 1, `project_update` 1, `task_update` 1; receivers: `annotator` 28, `manager` 23, `reviewer` 12, `frozen` 3, `neighbour_owner` 2, `superchecker` 2, `photo` 1; `owner`, `admin`, `nolang` none. Links are relative (`/projects/<id>`) | 3.0-3b |
| Notifications (the owner's own, and who has read what) | 50 for `owner`, made with `notifications.tasks.create_notification_handler` (the function every view calls; the owner is a member of no project): every type for every published main project in `PROJECTS` order until 50 (the 8 first projects have all six, `no-unassigned` has 2): `publish_project` 9, `add_member` 9, `remove_member` 8, `project_update` 8, `task_update` 8, `task_reject` 8 (no view produces it, K-65); the views' own titles; `task_update` and `task_reject` link to the project's first task when it has one. 83 notifications and 121 receiver rows in all. Read state (P-65): `UNREAD` in `work_rows.py` keeps the newest N of an account's notifications unread (`owner` 10, `annotator` 3, `reviewer` 2, `manager` 1, `superchecker` 0, `photo` 1) and the seed marks the older ones seen through the backend's `mark_seen` view as that account; `frozen` (3) and `neighbour_owner` (2) keep everything unread; `admin` and `nolang` have none (lists of 0, 1 for `photo`, 50 for `owner`). Only a run that made a notification touches the read state, so a walk's own reading survives a rerun | 3.0-3b2 |
| Scheduled report mails (3) | made through `AnalyticsViewSet.schedule_mail` as the person: `owner` weekly (Monday, 06:00) "TranslationEditing" and monthly (day 1) "QuestionAnswerEditing" for the organisation (the monthly one switched off through `update_scheduled_mail`: "Disabled"), `manager` daily "TextAuditing" for "Kokborok text (seed)"; the backend stores them as `PeriodicTask` rows named `Payment Report <key> <schedule> (seed)` (the view's own name holds the address and the time of the call; the seed renames it) with `CustomPeriodicTask`; the preview runs no Celery beat, so none ever runs (run count 0) and no mail is sent. `enable_mail` is on for `owner` and `manager` (`enable_email` as the owner) | 3.0-3b2 |

`ops/preview/.state/manifest.json` maps every key to its id (`seedVersion`, `anchor`, `org`, `users`, `workspaces`,
`datasets`, `projects`, and `counts` with `dataItems` (rows per dataset), `tasks` (per project), `taskStatus` (per project),
`annotations`, `bookmarks`, `notifications` (`total` and `unread` per account) and `scheduledMails` (`total` and `disabled` per person)), for example
`/#/my-organization/<org.main>`. On a fresh database (after `up --reset`) the datasets have ids 1 to 13 and the projects ids 1 to 14 in the order of
the tables above.

**What the dataset rows are.** Synthetic and clearly fake, none of it real data and no copyrighted text: invented short
sentences in English and standard Bengali (eight each, same meaning and order, cycled), and syllable placeholders (they
look like text of the script, they are not words of any language) for Kokborok in Bengali and Latin script, the five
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

**How the work is made (3.0-3b).** `seed_work.py` calls the backend's own views (`ProjectViewSet.create`, the member
views, publish, pull, `AnnotationViewSet.partial_update`, export, archive, remove annotator, bookmark) with a request factory
as the seeded person who would click the button, inside the seed's one transaction (P-55). A queued Celery task runs inline
when it is `projects.tasks.create_parameters_for_task_creation` or `projects.tasks.export_project_in_place`; any other task,
any `send_task`, any mail (Django's in-memory backend; a message in the outbox refuses the run), any name lookup other than
`db`, `redis` and `localhost` and any socket connection to another address raises and rolls everything back (exit 1; exit 7 when a project does not fit the backend's
registry before the first write). The guards open before the seed's transaction and close after it, so the dataset upload and the hooks registered with `transaction.on_commit` (they run just before the commit, still under the guards) are inside them; every refusal is recorded, so a view that swallows the exception with `try/except` still fails the run. The database driver (libpq) does not go through Python's sockets: the database host is fixed by the seed's own guard 5. The worker therefore receives nothing and the Logs tab of a project, which reads stored
Celery results, is empty (K-68). The first seed takes 5.5 to 7.1 s and a rerun 1.7 to 2.2 s from the shell command to its end
(about 320 view calls), `up --reset` with the dev server 77 s (3.0-3b2: first 9.6 s, 86 s). A project that exists is left alone: a rerun repairs nothing in it.

**The inbox (3.0-3b2).** The owner's notifications go through the backend's handler (it swallows its own errors, so the seed
looks the row up afterwards and refuses the run when it is missing); a notification is found again by title, type and receiver.
Schedules are found again by person, schedule, type and level, and `enable_email` runs only for a person who got a schedule in
that run. Both kinds hold nothing that varies: titles and names use fixed texts, and the dates (`PeriodicTask.date_changed` the
anchor, `CustomPeriodicTask.created_at` `dated(k)`, notifications by rank) are written last. A project deleted and made again
leaves its old notifications behind (nothing in the backend removes them): the bell then holds them too, and the checks count the
notifications of the projects that exist.

**What the checks do not cover.** Two seeds at the same time are not serialized (K-72). `verify_seed.py` compares only the main columns of each row (text, language, URLs;
the others are covered by the row counts and the `seed` mark), so a changed `domain`, `context` of a pair or
`metadata_json` beyond the mark is not named. A natural-key regression (a dataset found by another name or
organisation) is caught only by the Docker test (`npm run test:seed-real`, cases 7, 14, 16), not by the no-Docker tests:
CI runs it (job `seed-real`, since 3.0-5a). The structural test that the upload task sits behind the guards (`ast`) does not see an
`importlib` import before them; the recording fakes of the dataset app in `seed-guards.test.py` do. A failed upload
rolls the whole run back, but Postgres sequences are not rolled back: the next successful run gets higher ids (case 17
shows two ids lost), so ids 1 to 12 are promised only after `up --reset`. The exit-7 tripwire (`seed_rows.foreign_reference`)
refuses every URL scheme but http(s), `//host`, `www.`, userinfo, ports, IPv6 and non-ASCII hosts, `x@@y`, any host off
`preview.shoonya.invalid` (localhost too) and phone-like runs of 7 or more digits in every cell.
`ops/preview/.state/seed.log` holds the last seed run's output (mode 600; no password).

**Dates.** The seed is fixed: anchor 12 Dec 2026, 09:00 UTC; item `i` of a table is dated `(i * 7) % 120` days before it, and
nothing seeded is later than the anchor. The work spans 4 Aug-12 Dec 2026 (project `i` is created 130 days before the anchor
plus `i` hours and published a day later; an annotation is dated by its task's position, 119 days of spread; analytics
filter on the annotation's `updated_at`). Date-range pickers default to ranges relative to today: pick 1 Aug-12 Dec 2026
to see data. Screenshots and mocked tests fix the clock at 15 Dec 2026, 10:00 IST. One stored value is the real run time:
`django_celery_beat_periodictasks.last_update` (a singleton row that beat's change signal writes whenever a periodic task is saved,
so the three schedules set it to the seed's run time; nothing displays it and the seed does not rewrite it), so "nothing is later
than the anchor" holds for every value the seed writes except that one.

**Mail.** Every e-mail the backend sends (invites, e-mail change codes, reports) lands in Mailpit at
`http://localhost:8025`; nothing leaves the machine, and the seed itself sends none (Mailpit stays empty after `up`).
**Invite only `@preview.shoonya.invalid` addresses:** an invite creates a user, and a user outside that domain makes the
next seed refuse (exit 10; `up --reset` recovers).

## Preview a pull request

`scripts/preview.sh up --pr <n>` serves what CI built for pull request `<n>` (it is the "Preview:" line of a "ready for
your go" message). It needs the GitHub CLI logged in (`brew install gh`, `gh auth login`); the repository is fixed to
`sourav-dhar/shoonya-tp-studio`. What it does, in order: starts the backend (as every `up`), asks `gh` for the PR's head
commit, picks the successful run of the `CI` workflow **for that commit** (selected by commit, never by branch name: a
fork's PR can use the same branch name), downloads its `preview-bundle` artifact
(11 MB, a few seconds) into `ops/preview/.state/bundle-pr<n>` and serves it on `127.0.0.1:3010` (`App:  http://localhost:3010
(PR <n>: CI run <id> of <sha7>)`). A second `up --pr <n>` with the same run prints `reusing the bundle of CI run
<id>` and downloads nothing (the kept bundle is checked against the API port again).

- The bundle is CI's build of the pull request merged into the base branch at the time of that run. Only a run for the
  PR's current head commit is served: while CI runs for a new push, or when it is red, `up` stops with `no successful
  CI run for the head of PR <n> (<sha7>) yet` (exit 3; `gh pr checks <n> --repo sourav-dhar/shoonya-tp-studio`); it
  never serves an older commit's bundle. A manual way around a red run: `gh run download <id> --repo sourav-dhar/shoonya-tp-studio -n preview-bundle -D
  /tmp/pr<n>` and `scripts/preview.sh up --bundle /tmp/pr<n>`.
- It is somebody's code running in your browser next to the throwaway logins, so only pull requests from branches of
  this repository are served (CI already ran that code); a PR from a fork is refused (exit 2).
- **A served bundle is arbitrary JavaScript at `http://localhost:3010`.** It can call the preview API at 8010 as the
  logged-in preview user, read the non-HttpOnly cookies and `localStorage` of other pages on `localhost` (cookies are
  shared between ports), send requests to other `localhost` ports and to the internet. The check of `static/js/main.*.js`
  for `"http://localhost:<port>"` is a string check, not an integrity check; a downloaded artifact is also refused when
  it holds a link or a special file. Use a browser profile with no other `localhost` sessions for previews, and only
  preview code you or CI have seen.
- The bundle calls the preview API at `http://localhost:8010` (CI builds it with `npm run build:preview`); with another
  `PREVIEW_API_PORT` it is refused (`was not built for http://localhost:<port>`).
- CI keeps artifacts 14 days: after that `could not be downloaded` (exit 3); `gh run rerun <id> --repo
  sourav-dhar/shoonya-tp-studio` builds a new one.
- Disk: 11 MB per previewed PR under `ops/preview/.state/` (git-ignored); `--reset` keeps them (they do not depend on the
  database). Free it with `rm -rf ops/preview/.state/bundle-pr*`.
- Memory: the bundle server is about 0.1 GB, the dev server about 2 GB.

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
| "PREVIEW_PROJECT must start with shoonya-preview" (exit 2) | unset `PREVIEW_PROJECT`, or name it `shoonya-preview-<something>` (letters, digits, `-` and `_` only, no spaces); the script never touches another compose project |
| "node_modules is missing" (exit 2) | `npm ci --legacy-peer-deps`, or `--no-frontend` |
| "the backend clone ... has origin ..., not ..." or "looks like a working checkout" (exit 3) | `CORE_DIR` points at something that is not a clone of the backend fork: remove it, or point `CORE_DIR` at a throwaway clone (or unset it) |
| "backend clone not found ... git clone failed" or "cannot fetch ..." (exit 3) | check the network; or set `CORE_DIR` to an existing clone of the backend fork |
| "start Docker Desktop" (exit 4) | `open -a Docker`, wait until it is running, retry |
| "no successful CI run for the head of PR <n> (<sha7>) yet" (`--pr`, exit 3) | CI is still running for the newest push, or red: `gh pr checks <n> --repo sourav-dhar/shoonya-tp-studio`; wait for green, or use the manual workaround in "Preview a pull request" |
| "the preview-bundle of CI run <id> could not be downloaded" or "cannot read PR <n>" (`--pr`, exit 3) | the artifact is older than 14 days (`gh run rerun <id> --repo sourav-dhar/shoonya-tp-studio`), the PR number is wrong, or `gh` is not logged in (`gh auth status`, `gh auth login`) |
| "was not built for http://localhost:<port>" (`--bundle`, `--pr`, exit 2) | the bundle calls another API: build with `npm run build:preview` (port 8010), or with `REACT_APP_BASE_URL=http://localhost:<port>` and use the same `PREVIEW_API_PORT` |
| "comes from another repository" (`--pr`, exit 2) | `--pr` serves only branches of this repository; for a fork's PR read its code first, then download its bundle yourself and use `--bundle` |
| "port <n> is taken" (exit 5) | stop what uses it (`lsof -iTCP:<n> -sTCP:LISTEN`); never stop the older stack on 8001/3100 |
| health timeout or a failed compose step (exit 6) | the last 50 web log lines are printed; then `scripts/preview.sh logs web`; often a migration error after the pin changed: `up --reset` |
| "failed to create network ... all predefined address pools have been fully subnetted" (exit 6) | Docker has no address range left for another compose project (many stacks run on this machine): stop one of your own stacks that you do not need, then retry; never prune or stop another stack |
| the dev server did not answer (exit 6) | `scripts/preview.sh logs frontend`; `--no-frontend` debugs the backend alone |
| "the backend clone has local changes" (exit 7) | inspect the clone (`CORE_DIR`), discard the changes (`git -C <clone> checkout -- . && git -C <clone> clean -fd`); it is a throwaway clone |
| "the preview database was migrated by ..., which is not an ancestor of the pin" (exit 8) | the pin went backwards or sideways: `scripts/preview.sh up --reset` |
| "the bootstrap login was refused" (exit 9, `up --no-seed`) | the message names the guard: a user outside `@preview.shoonya.invalid` exists (usually an invite sent during a preview: `up --reset`; if it is a database you did not create with the preview, stop: it is not a preview database), the database is not the preview's (host `db`, user `preview`, name `main`), production security is on, `ENV` is not `dev` or `ci`, or the container is not a preview container |
| the first image build stalls for many minutes (K-56) | the image downloads the nltk `punkt` data from `raw.githubusercontent.com` while building: stop it (Ctrl-C), check the network, run `scripts/preview.sh up --build` again; a cold build takes about 7 minutes with a good network |
| a page answers 500 | `scripts/preview.sh logs web`, then add a row to `KNOWN-ISSUES.md` with the traceback's last line (Admin "Queued Tasks Status" always does: K-41) |
| "the seed did not complete (exit n)" (exit 10) | the seed's own message is printed above it and `ops/preview/.state/seed.log` holds the output: exit 3, 4 or 5 mean the container is not a preview container or the database is not the preview's (stop: never seed it); exit 6, a user outside `@preview.shoonya.invalid` (usually an invite sent during a preview): `scripts/preview.sh up --reset`; exit 7 a data error in `scripts/seed` (the account catalogue, the dataset tables, the work tables or a row or text naming an address or URL off the preview domain, or a project that does not fit the backend's registry); exit 2 the accounts file is damaged (delete `ops/preview/.state/accounts.local.json`, then `scripts/preview.sh up --reset`); exit 1 anything else (rolled back: nothing was written), often because the stack is not running: `scripts/preview.sh status` |
