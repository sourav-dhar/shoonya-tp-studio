# Phase 3 preview guide

One command brings up the backend (from the `backend-repo` checkout next to this repository) in Docker, migrates,
seeds throwaway data and starts the frontend. The owner and every agent preview each task this way. The stack and the
seed arrive with stage 3.0 tasks 3.0-2 and 3.0-3; until then this file describes what they will deliver. Everything
here is local and throwaway: no value in it is used on the live server, and nothing here talks to it.

## Prerequisites

- Docker Desktop running (`open -a Docker`).
- The backend checkout at `../backend-repo` (or set `CORE_DIR`).
- Node 22 and `npm ci --legacy-peer-deps` done in this repository.
- Free ports 8010 (API), 3010 (web), 8025 (mail). The older manual local stack uses 8001 and 3100 and the backend's
  `docker-compose-local.yml`: the preview never touches it (`DECISIONS.md` P-1); never stop or reset it.

## Commands

| Command | What it does |
|---|---|
| `scripts/preview.sh up` | start db, redis, mailpit, web, celery (compose project `shoonya-preview`), migrate, seed, start the dev server; prints the URLs and the accounts |
| `scripts/preview.sh up --reset` | delete the preview database volume first, then everything above (fresh seed) |
| `scripts/preview.sh up --build` | rebuild the backend image (after backend code changed) |
| `scripts/preview.sh up --no-frontend` / `--no-seed` | backend only / skip the seed |
| `scripts/preview.sh up --bundle <dir>` | serve a built bundle instead of the dev server |
| `scripts/preview.sh up --pr <n>` | download PR `<n>`'s CI `preview-bundle` and serve it (what the owner uses to check a PR) |
| `scripts/preview.sh seed` / `accounts` | re-run the seed / print the accounts table |
| `scripts/preview.sh status` / `logs [service]` | containers and frontend state / last log lines |
| `scripts/preview.sh down` | stop everything, keep the data |

URLs: app `http://localhost:3010`, API `http://localhost:8010`, mail (Mailpit) `http://localhost:8025`. First image
build takes several minutes; the dev server compiles in 1-2 minutes.

## Accounts (seed 3.0-3)

Addresses are on the reserved domain `preview.shoonya.invalid`; passwords are throwaway and live only in
`scripts/seed/accounts.local-ci-only.json` (`scripts/preview.sh accounts` prints them). Never create these accounts on
a live server.

| Key | Role | What it shows |
|---|---|---|
| `annotator` | 1 Annotator | member of most projects; 5 notifications (3 unread); bookmarked `qa-published` (listed first) |
| `reviewer` | 2 Reviewer | annotator and reviewer on `qa-published`, reviewer on `translation-review` and `audit-supercheck`; 2 notifications |
| `superchecker` | 3 Super checker | super-checker on `audit-supercheck` |
| `manager` | 4 Workspace manager | manager of `kok-text`; 1 notification; a daily scheduled mail |
| `owner` | 5 Organisation owner | owns the main organisation; 50 notifications (10 unread); 2 bookmarks; a weekly scheduled mail |
| `admin` | 6 Admin | no notifications (empty state) |
| `frozen` | 1 | frozen in `kok-text` and `qa-published` (pull disabled: "You're no more a part of this project") |
| `inactive` | 1 | cannot log in ("User is inactive.") |
| `unverified` | 1 | pending e-mail change |
| `nolang` | 1 | no languages, member of nothing (empty states; target of add-member flows) |
| `photo` | 1 | has a profile photo |
| `invited` | 1 | invite not accepted (cannot log in) |
| `neighbour_owner` | 5 | owner of a second organisation, created first so it has id 1 (shows D6) |

## Seeded data (names end in "(seed)")

| Kind | Keys and what they are for |
|---|---|
| Workspaces | `kok-text` (managers, members, a frozen user, `public_analytics` on), `bengali-text`, `archived`, `empty`, `neighbour` (other organisation) |
| Datasets | `kok-sentences` (40), `bn-sentences` (30), `en-kok-pairs` (1,200: large pages), `kok-qa` (60), `kok-qa-derived` (10, has a parent), `kok-summaries` (20), `mixed-audit` (30: mixed scripts, a 2,000-character row, a duplicate pair), `empty-sentences` (0), `speech` (5), `ocr-docs` (5), `neighbour-sentences` (5) |
| Projects | `qa-published` (stage 1; labeled, draft, skipped, assigned and unassigned tasks), `translation-review` (stage 2; review states), `audit-supercheck` (stage 3; super-check states), `summaries-draft` (not published, no members), `bn-mono-translation`, `contextual`, `collection` (collection mode), `archived`, `no-unassigned` (pull disabled), `acoustic` (audio screen link), `ocr` (OCR screen link), `neighbour` (other organisation: must never appear for `owner`) |

Ids differ per database: `ops/preview/.state/manifest.json` maps every key to its id (for example
`/#/projects/<projects.qa-published>`).

**Dates.** All seeded activity lies between 15 Aug and 12 Dec 2026. Date-range pickers default to ranges relative to
today: pick 15 Aug-12 Dec 2026 to see data. Screenshots in CI freeze the clock at 15 Dec 2026, 10:00 IST.

**Mail.** Every e-mail the backend sends (invites, e-mail change codes, reports) lands in Mailpit at
`http://localhost:8025`; nothing leaves the machine.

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
| health timeout (exit 6) | `scripts/preview.sh logs web`; often a migration error after a backend change: `up --build` |
| "backend checkout not found" (exit 3) | set `CORE_DIR` to the backend checkout |
| a page answers 500 | `scripts/preview.sh logs web`, then add a row to `KNOWN-ISSUES.md` with the traceback's last line |
| the seed refuses to run | it found a user outside `@preview.shoonya.invalid`: you are not on the preview database; stop |
