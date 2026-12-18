# Phase 3 preview guide

One command brings up the backend in Docker, migrates, seeds throwaway data and starts the frontend. The owner and
every agent preview each task this way. The stack and the seed arrive with stage 3.0 tasks 3.0-2 and 3.0-3a/b; until
then this file describes what they will deliver. Everything here is local and throwaway: no value in it is used on the
live server, and nothing here talks to it.

## Which backend runs

The preview builds the backend from a **separate clone** at `../backend-preview`, checked out at the sha in
`ops/ci/core-ref` (the same version CI's `e2e-real` and the fixture recorder use; P-12, D14 pending). It never builds
from the owner's `backend-repo` checkout and never changes it. `scripts/preview.sh up` creates the clone on first use;
if the clone has local changes it stops (exit 7). To preview a different backend version, change `ops/ci/core-ref` in
a branch (its own PR, which re-records fixtures).

## Prerequisites

- Docker Desktop running (`open -a Docker`).
- Network access the first time (the clone into `../backend-preview`).
- Node 22 and `npm ci --legacy-peer-deps` done in this repository.
- Free ports 8010 (API), 3010 (web), 8025 (mail). The older manual local stack uses 8001 and 3100 and the backend's
  `docker-compose-local.yml`: the preview never touches it (`DECISIONS.md` P-1); never stop or reset it.

## Commands

| Command | What it does |
|---|---|
| `scripts/preview.sh up` | start db, redis, mailpit, web, celery (compose project `shoonya-preview`; the worker consumes the `default`, `functions` and `reports` queues), migrate, seed, start the dev server; prints the URLs and the accounts |
| `scripts/preview.sh up --reset` | delete the preview database volume first, then everything above (fresh seed) |
| `scripts/preview.sh up --build` | rebuild the backend image (after `ops/ci/core-ref` changed) |
| `scripts/preview.sh up --ci-env` | run the backend as CI does (`ENV=ci`, DEBUG off); used when recording fixtures |
| `scripts/preview.sh up --no-frontend` / `--no-seed` | backend only / skip the seed |
| `scripts/preview.sh up --bundle <dir>` | serve a built bundle instead of the dev server |
| `scripts/preview.sh up --pr <n>` | download the `preview-bundle` of PR `<n>`'s newest **successful** CI run and serve it (what the owner uses to check a PR) |
| `scripts/preview.sh seed` / `accounts` | re-run the seed / print the accounts table |
| `scripts/preview.sh status` / `logs [service]` | containers and frontend state / last log lines |
| `scripts/preview.sh down` | stop everything, keep the data |

URLs: app `http://localhost:3010`, API `http://localhost:8010`, mail (Mailpit) `http://localhost:8025`. First image
build takes several minutes; the dev server compiles in 1-2 minutes.

## Accounts (seed 3.0-3a)

Addresses are on the reserved domain `preview.shoonya.invalid`; passwords are throwaway and live only in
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

## Seeded data (names end in "(seed)")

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

1. `scripts/preview.sh up --reset` (or `up --pr <n>` for a PR's bundle).
2. Log in as the accounts the card names; follow its checklist; compare with what it says you should see.
3. For widths, use the browser's device toolbar at 390 px and 360 px; for large text set the browser's default font
   size to 32 px.
4. Take the screenshots the PR needs; note anything odd in the session note.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "start Docker Desktop" (exit 4) | `open -a Docker`, wait, retry |
| "port <n> is taken" (exit 5) | stop what uses it (`lsof -iTCP:<n> -sTCP:LISTEN`); never stop the older stack on 8001/3100 |
| health timeout (exit 6 of `preview.sh`) | `scripts/preview.sh logs web`; often a migration error after the pin changed: `up --build` |
| "backend checkout not found" or the clone failed (exit 3) | check the network; or set `CORE_DIR` to an existing clone |
| "the backend clone has local changes" (exit 7) | inspect `../backend-preview`, discard the changes (it is a throwaway clone) |
| the seed refuses with "user(s) outside @preview.shoonya.invalid" (seed exit 6) | usually an invite sent during a preview: `scripts/preview.sh up --reset`. If it happens on a database you did not create with the preview, stop: it is not a preview database |
| a page answers 500 | `scripts/preview.sh logs web`, then add a row to `KNOWN-ISSUES.md` with the traceback's last line (Admin "Queued Tasks Status" always does: K-41) |
