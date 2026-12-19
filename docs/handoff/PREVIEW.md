# Phase 3 preview guide

One command brings up the backend in Docker, migrates, creates one throwaway login and starts the frontend. The owner
and every agent preview each task this way. Status: the stack, the login, `up`/`down`/`status`/`logs`/`accounts`,
`--reset`, `--build` and `--no-frontend` exist since task **3.0-2a**; `--bundle`, `--pr` and `--ci-env` arrive with
**3.0-2b**; the seeded accounts and data arrive with **3.0-3a/b** (sections below marked "3.0-3a" describe what they
will deliver). Everything here is local and throwaway: no value in it is used on the live server, and nothing here
talks to it.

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
| `scripts/preview.sh up` | prepare the clone at the pin, build the image if needed, start db, redis, mailpit (compose project `shoonya-preview`), migrate, start web and celery (the worker consumes the `default`, `functions` and `reports` queues: K-40), wait for health, create the login, start the dev server, print the URLs and the login | 3.0-2a |
| `scripts/preview.sh up --reset` | delete the preview database volume first (and the login: a new password), then everything above | 3.0-2a |
| `scripts/preview.sh up --build` | rebuild the backend image even when its label matches the pin | 3.0-2a |
| `scripts/preview.sh up --no-frontend` | backend only (no dev server: saves about 2 GB of RAM) | 3.0-2a |
| `scripts/preview.sh status` / `logs [service]` | containers, dev server state, pin; last 200 lines of a compose service (`logs frontend`: the dev server; the service name must match `[a-z][a-z0-9_-]*`) | 3.0-2a |
| `scripts/preview.sh accounts` | print the login | 3.0-2a |
| `scripts/preview.sh down` | stop the dev server and the containers; the database volume is kept | 3.0-2a |
| `scripts/preview.sh up --ci-env` | run the backend as CI does (`ENV=ci`, DEBUG off); used when recording fixtures | 3.0-2b |
| `scripts/preview.sh up --bundle <dir>` | serve a built bundle instead of the dev server | 3.0-2b |
| `scripts/preview.sh up --pr <n>` | download the `preview-bundle` of PR `<n>`'s newest **successful** CI run and serve it (what the owner uses to check a PR) | 3.0-2b |
| `scripts/preview.sh seed` and the seeded accounts | seed the data | 3.0-3a |

URLs: app `http://localhost:3010`, API `http://localhost:8010`, mail (Mailpit) `http://localhost:8025`. Environment
variables: `CORE_DIR`, `PREVIEW_CORE_URL`, `PREVIEW_PROJECT`, `PREVIEW_API_PORT`, `PREVIEW_WEB_PORT`,
`PREVIEW_MAIL_PORT`, `PREVIEW_HEALTH_TIMEOUT` (180 s), `PREVIEW_WEB_TIMEOUT` (240 s), `PREVIEW_DRY_RUN=1` (prints the
state-changing commands instead of running them: how CI tests the script without Docker). Mail links use the default
ports (`ops/preview/preview.env`): with other ports only the links inside mails are wrong.

Exit codes: 0 ok; 2 usage, or `ops/ci/core-ref` is not one 40-character lowercase sha; 3 the clone is missing and cannot
be created, or the pinned sha cannot be fetched; 4 Docker is not running; 5 a port is taken by something that is not
this preview; 6 a timeout or a failed compose step (the last 50 lines of the web log are shown); 7 the backend clone
has local changes; 8 the database was migrated by a newer backend (needs `--reset`); 9 the bootstrap login was refused;
1 nothing to show (`logs frontend` before a dev server ran, `accounts` before the first `up`).

## Login before the seed (3.0-2a)

`up` creates one throwaway account through the guarded `ops/preview/bootstrap.py` (P-46):
`bootstrap@preview.shoonya.invalid`, role 5, superuser, **no organisation**. Its password is random, generated per
database, and lives only in the git-ignored `ops/preview/.state/accounts.local.json` (mode 600); `up` prints it in the
summary and `scripts/preview.sh accounts` prints it again. It changes on `up --reset`. Log in at `http://localhost:3010`
("Log in" on the landing page): you land on an empty Projects page (the table says "No records"; the header shows
Organization, Projects, Datasets, Analytics, Admin). The bootstrap script refuses to run unless the container is a
preview container (`SHOONYA_PREVIEW=1`), `ENV` is `dev` or `ci`, production security is off, the database host is
the preview's `db`, and every user in the database is on `@preview.shoonya.invalid`. 3.0-3a decides whether the seed
keeps this account.

The dev server is started with `REACT_APP_BASE_URL` and `REACT_APP_APIGW_BASE_URL` both set to the preview API
(`src/config/config.js` reads both), so a value in your shell or in `.env.local` cannot send requests, or the
throwaway token, to another host. Ctrl-C during `up` does not stop a dev server that is already running: stop it with
`scripts/preview.sh down` (`frontend.pid` holds the pid and the process start time; `down` only kills the process it
started). The image tags `postgres:11` and `redis:7-alpine` are mutable and old; only Mailpit is pinned by digest (the
database files are throwaway, so a newer patch release is harmless).

**Until the seed exists (3.0-3a), the bootstrap login has no organisation**, so pages that need one are expected to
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

Not yet available: this describes what task 3.0-3a delivers. Addresses are on the reserved domain `preview.shoonya.invalid`; passwords are throwaway and live only in
`scripts/seed/accounts.local-ci-only.json` (`scripts/preview.sh accounts` prints them). Never create these accounts on
a live server. Only `owner` is a superuser.

| Key | Role | What it shows |
|---|---|---|
| `annotator` | 1 Annotator | member of most projects; 5 notifications (3 unread); bookmarked `qa-published` (listed first) |
| `reviewer` | 2 Reviewer | annotator and reviewer on `qa-published`, reviewer on `translation-review` and `audit-supercheck`; 2 notifications |
| `superchecker` | 3 Super checker | super-checker on `audit-supercheck` |
| `manager` | 4 Workspace manager | manager of `kok-text`; 1 notification; a daily scheduled mail |
| `owner` | 5 Organisation owner, superuser | owns the main organisation, like the live owner; 50 notifications (10 unread); 2 bookmarks; a weekly scheduled mail; the role-5 account of the screenshots |
| `owner_plain` | 5 Organisation owner | a plain owner in the main organisation (not creator, not superuser) |
| `admin` | 6 Admin | no notifications (empty state) |
| `frozen` | 1 | frozen in `kok-text` and `qa-published` (pull disabled: "You're no more a part of this project") |
| `inactive` | 1 | cannot log in ("User is inactive.") |
| `unverified` | 1 | pending e-mail change |
| `nolang` | 1 | no languages, member of nothing (empty states; target of add-member flows) |
| `photo` | 1 | has a profile photo (a file the frontend serves) |
| `invited` | 1 | invite not accepted (cannot log in) |
| `neighbour_owner` | 5 | owner of a second organisation, created first so it has id 1 (shows D6) |

## Seeded data (names end in "(seed)", 3.0-3a)

| Kind | Keys and what they are for |
|---|---|
| Workspaces | `kok-text` (managers, members, a frozen user, `public_analytics` on), `bengali-text`, `archived`, `empty`, `neighbour` (other organisation) |
| Datasets | `kok-sentences` (40), `bn-sentences` (30), `en-kok-pairs` (1,200: large pages), `kok-qa` (60), `kok-qa-derived` (10, has a parent), `kok-summaries` (20), `mixed-audit` (30: mixed scripts including 5 Chakma-script rows, a 2,000-character row, a duplicate pair), `empty-sentences` (0), `speech` (5), `ocr-docs` (5), `neighbour-sentences` (5) |
| Projects | `qa-published` (stage 1; labeled, draft, skipped, assigned and unassigned tasks), `translation-review` (stage 2; review states), `audit-supercheck` (stage 3; super-check states), `summaries-draft` (not published, no members), `bn-mono-translation`, `contextual`, `collection` (collection mode), `archived`, `no-unassigned` (pull disabled), `acoustic` (audio screen link), `ocr` (OCR screen link), `neighbour` (other organisation: must never appear for `owner`) |

Ids differ per database: `ops/preview/.state/manifest.json` maps every key to its id (for example
`/#/projects/<projects.qa-published>`).

**Dates.** All seeded activity lies between 15 Aug and 12 Dec 2026. Date-range pickers default to ranges relative to
today: pick 15 Aug-12 Dec 2026 to see data. Screenshots and mocked tests fix the clock at 15 Dec 2026, 10:00 IST.

**Mail.** Every e-mail the backend sends (invites, e-mail change codes, reports) lands in Mailpit at
`http://localhost:8025`; nothing leaves the machine. **Invite only `@preview.shoonya.invalid` addresses:** an invite
creates a user, and a user outside that domain makes the next seed refuse (exit 6).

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
| "the bootstrap login was refused" (exit 9) | the message names the guard: a user outside `@preview.shoonya.invalid` exists (usually an invite sent during a preview: `up --reset`; if it is a database you did not create with the preview, stop: it is not a preview database), or the container is not a preview container |
| the first image build stalls for many minutes (K-56) | the image downloads the nltk `punkt` data from `raw.githubusercontent.com` while building: stop it (Ctrl-C), check the network, run `scripts/preview.sh up --build` again; a cold build takes about 7 minutes with a good network |
| a page answers 500 | `scripts/preview.sh logs web`, then add a row to `KNOWN-ISSUES.md` with the traceback's last line (Admin "Queued Tasks Status" always does: K-41) |
| the seed refuses with "user(s) outside @preview.shoonya.invalid" (seed exit 6, 3.0-3a) | same as exit 9 above: `scripts/preview.sh up --reset` |
