# Releasing the frontend

How a frontend release is built, signed and published, what each check is for, what the owner does once, and what to
do when something goes wrong. Task 3.0-7 (7a: the scripts, 7b: the workflow). The server side (the puller that installs
a release) is task 3.0-8 in the backend repository: its runbook section is "Frontend releases (pulled)".

Public repository: nothing in this file, in a release, in a release note or in a workflow log may name the server, a host,
an address, a mailbox or a key. The public key's **fingerprint** is public and is recorded at the end of this file.

## What a release is

A GitHub Release named by its tag, `frontend-<yyyymmdd>-<hhmm>-<7 characters of the commit>` (UTC, for example
`frontend-20261219-1530-1a2b3c4`), with exactly three files:

| File | What it is |
|---|---|
| `<tag>.tar.gz` | the production bundle (`build/`), packed by `scripts/release/archive.py pack`: only `./` paths, regular files and directories, owner 0, fixed times and modes |
| `SHA256SUMS` | one line, `<sha256>  <tag>.tar.gz` |
| `SHA256SUMS.sig` | an OpenSSH signature of `SHA256SUMS` (`ssh-keygen -Y sign`, namespace `shoonya-frontend-release`, principal `frontend-release`) |

The server verifies the signature with a public key it holds in a root-owned file, then the checksum, then inspects the
archive with its own copy of `archive.py` (`docs/handoff/vendored-copies.md`), then installs it. A release is never
installed on any other evidence (no tag name, no download URL, no unsigned file).

## What each check is for

| Where | Check | Why |
|---|---|---|
| `release-gate` | the run is a `workflow_dispatch` on `refs/heads/master`, **its first attempt**, and its commit is **the current tip of master** (read from GitHub) | a branch must not be able to start the build that gets signed; a re-run of an old run keeps its old commit and `ref=master` but would get today's date in its tag, which the server's older-tag guard (it compares the date part) would accept: a rollback of the live site to old code (security review I-1). The signing job refuses a re-run as well |
| `release-gate` | `ops/release/allowed_signers` holds a real key line | fails in seconds with a clear message instead of after a 20 minute build |
| `release-gate` | `scripts/release/ci-green.sh`: every check in `ops/release/required-checks.json` is green on this commit | never release a commit CI has not passed. It takes the newest run of each name (a failed re-run after an earlier success is red), only from the GitHub Actions app, only from `ci.yml` runs of `push` or `pull_request` on exactly this commit (a `workflow_dispatch` run of `ci.yml`, which may use another backend pin, and the release workflow's own jobs do not count) |
| `release-gate` | the two build values are set and well formed | `src/config/config.js` falls back to `http://localhost:8000` when the API address is empty: a missing secret would build a bundle that talks to localhost |
| `release-gate` | chooses the tag, once | the signing job must not take the tag from the job that runs npm |
| `release-build` | `scripts/release/check-build.sh` | the same checks the server's smoke step makes (root element, title, main script, manifest, no source maps, no unlisted files, the API origin occurs in the bundle), so a release the server would refuse is never published |
| `release-build` | `e2e-release/` smoke test, no network, enforced Content-Security-Policy | a bundle that breaks under the live host's policy never ships |
| `release-sign` | `archive.py inspect` and `check-build.sh` again, on the downloaded archive, with the expected API origin from the secret | the build job is not trusted: the job that holds the key looks at what it is about to sign |
| `release-sign` | `sign.sh <dir> <tag>` | recomputes `SHA256SUMS` itself, requires exactly the two files, the gate's tag, a tag not in the future, and a key that is listed in the committed `allowed_signers` (a rotated secret with a stale committed key stops here) |
| `release-sign` | `RELEASE_MODE=1 verify.sh <dir> ops/release/allowed_signers <tag>` | the signature checks out against the committed public key, for this tag only |
| `release-sign` | `publish.sh` | creates a draft for this commit, reads every asset back and requires it to equal the verified file, only then makes it public and the latest release; deletes its own draft on any failure and never a public release |

## What the workflow guarantees (and `scripts/ci/release-workflow.test.js` pins)

| Property | How |
|---|---|
| only by hand, only from master | the only trigger is `workflow_dispatch`; the first step of the gate refuses any other event or ref; the signing job checks again; the `release` environment's deployment branch is `master` only |
| the key is seen by one step of one job | `RELEASE_SIGNING_KEY` is an environment secret; only the step "Sign" of `release-sign` has it in its `env`; `sign.sh` copies it to a variable that is not exported, writes it to a mode-600 file in a private directory that a trap removes, never prints it, and switches tracing off |
| the job that runs npm has no key and no token | `release-build`: `contents: read`, no environment, no `GH_TOKEN`; its checkout drops credentials |
| the job that holds the key runs no repository code outside `scripts/release` | sparse checkout of `scripts/release` and `ops/release`; no npm, npx, node, package cache or third-party action but the artifact upload |
| least privilege per job | gate: `contents`, `checks`, `actions` read; build: `contents` read; sign: `contents` write and `actions` read. Nothing else, and only one `write` in the file |
| supply chain | the release build installs with `npm ci --legacy-peer-deps --ignore-scripts` (only `core-js`, `core-js-pure` and `fsevents` have install scripts in the lockfile; the build needs none of them) and then runs this repository's own `node scripts/patch-label-studio.js` (the Label Studio mark offsets fix; it fails the build if the installed file is not the expected one); every action is pinned to a full commit sha (resolved against the upstream tag with `gh api repos/actions/<name>/git/matching-refs/tags/<tag>`, the same sha `ci.yml` uses); no `pull_request_target`, no `workflow_run`, no reusable workflow; no expression is expanded inside any script (inputs reach scripts through `env`) |
| the tag cannot be chosen by the build | the gate computes it (`date -u`) and validates it; the build and signing jobs read `needs.gate.outputs.tag`; `sign.sh` requires the archive to carry exactly that tag and `publish.sh` requires it to end with this commit's first seven characters |
| one release at a time per ref | `concurrency: release-<ref>`, never cancelled (a dispatch from another branch, refused in its gate, does not queue behind master's) |
| job names cannot collide with CI check names | `release-gate`, `release-build`, `release-sign`: a release job can neither satisfy nor break the CI gate |

What a compromised **build job** (a malicious npm dependency, for example) can do: produce a bad bundle. It cannot sign
(no key), publish (read-only token, no environment), choose the tag, or reach the key. The signing job rejects
anything that is not a plain archive of regular files (`archive.py inspect`), that lacks the expected API origin, or
that fails `check-build.sh`. It cannot be stopped from putting wrong JavaScript inside a well-formed bundle: the
signature says "this came out of the release workflow", not "this is good" (accepted: `KNOWN-ISSUES.md` K-133, with what
would reduce it, and the threat model below). What a compromised **repository maintainer account** can do: anything the owner can: dispatch from
`master` (OQ-A: no environment reviewer while agents act through the owner's account).

## Prerequisites the owner must keep true (security review I-3)

- **Protect `master` (task 3.0-9a) before any other collaborator or token can push to it.** Until it is protected, the owner
  is the only collaborator, and no other account or token is added. Anyone who can push to `master` and dispatch can
  release, and the environment's branch policy only says "master", not who may write there.
- **Put a required reviewer on the `release` environment when the agents get their own GitHub account (OQ-A / OQ-B).** While
  they act through the owner's account a reviewer rule would not separate agent from owner, so the environment has none
  and the owner's "go" in chat is the human gate. `setup-release-env.sh` keeps a reviewer you add in the settings when it
  is run again; `--check` does not require one.

## One-time setup by the owner (about 3 minutes)

Nobody else can do this and nothing is pasted in chat. In your own terminal, from a checkout of this repository on the
branch that contains `scripts/release/setup-release-env.sh` (after the 3.0-7b pull request is merged, `master`):

```bash
cd <your checkout of sourav-dhar/shoonya-tp-studio>
bash scripts/release/setup-release-env.sh
```

You see:

```
setup-release-env: this will change sourav-dhar/shoonya-tp-studio:
  - create or update the protected environment "release" (deployment branch: master only; no reviewer; admins cannot bypass)
  - generate a signing key straight into the environment secret RELEASE_SIGNING_KEY (never shown, never saved)
  - write its public line into ops/release/allowed_signers in this checkout (you commit it)
  - set the repository secrets REACT_APP_BASE_URL and REACT_APP_JOIN_EMAIL (you type the values; they are not echoed)
Type yes to continue:
```

Type `yes`. Then it asks for two values (nothing you type is shown; a wrong value is refused without repeating it):

1. `Live API address, https://host (no port, no path)`: the live API address from your private handoff file, URLs
   section. Letters, digits, dots and hyphens only.
2. `Project mailbox, a plain address like name@host (Enter for none)`: the project's contact mailbox (letters, digits and
   `._%+-` before the at sign; anything else is refused). Enter alone leaves it
   unset: the landing page then shows its invitation-only text without a mail link.

It ends with:

```
release environment: OK (branch policy: master)
admins can bypass: no
signing key: stored in the release environment; private copy deleted
public key fingerprint: SHA256:...
build values: set
next: commit ops/release/allowed_signers (it holds the public line only), then run: bash scripts/release/setup-release-env.sh --check
setup-release-env: DONE
```

Tell the controller "done" (no values). If `admins can bypass: YES` is printed, the API did not accept the setting: in the
repository's Settings, Environments, `release`, switch off "Allow administrators to bypass configured protection rules".

Then, with the controller (or yourself): `git add ops/release/allowed_signers` and commit it (it holds one public line),
and run `bash scripts/release/setup-release-env.sh --check` (read-only, names only): it prints the same four status lines
and `setup-release-env: CHECK OK`. It also verifies that the environment's only deployment branch policy is a branch policy
named `master` with custom policies on, and that `RELEASE_SIGNING_KEY` is **not** also a repository secret. Record the fingerprint at the end of this file.

Running the script again is safe: it keeps a key that is already stored, and replaces a key whose secret is gone
(together with its line); it keeps any required reviewer that was added to the environment in the meantime. `--rotate` is for changing the key on purpose (below). `--skip-build-values` leaves the two
values alone. The script refuses (exit 3) unless `gh` is logged in as an admin of exactly this repository and the
checkout's `origin` is that repository; it creates nothing before you type `yes`.

If the `release` environment does not exist when the workflow runs, GitHub creates it **without** any protection and
without the key; the signing job then stops at "RELEASE_SIGNING_KEY is empty" and, because the gate also checks the
committed public key, normally never gets that far. Run the setup script first.

## Cadence (D13) and the procedure

A release is made **once per stage** (after the stage-close checklist in `README.md`, "Closing a stage") **and for urgent
fixes**. The controller dispatches it; the owner's "go" in chat is the human gate (OQ-A).

Dry run (builds, signs, verifies; publishes nothing; the signed files are kept for 7 days as the artifact `release-dry-run`):

```bash
gh workflow run release.yml --repo sourav-dhar/shoonya-tp-studio --ref master -f dry_run=true
gh run list --workflow release.yml --repo sourav-dhar/shoonya-tp-studio --limit 1      # note the run id
gh run watch <run id> --repo sourav-dhar/shoonya-tp-studio --exit-status                # three jobs green
dir="$(mktemp -d)" && gh run download <run id> --repo sourav-dhar/shoonya-tp-studio -n release-dry-run -D "$dir"
tag="$(basename "$dir"/frontend-*.tar.gz .tar.gz)"
RELEASE_MODE=1 scripts/release/verify.sh "$dir" ops/release/allowed_signers "$tag"       # verify: OK
```

Real release (with the owner's go):

```bash
gh workflow run release.yml --repo sourav-dhar/shoonya-tp-studio --ref master -f dry_run=false
```

It dispatches only from `master`, only after every check in `ops/release/required-checks.json` is green on that commit
(wait for the CI run of the merge commit first). Within about five minutes the server's puller should have deployed the tag
(its `status`); the controller checks it. **Re-runs are refused** (both "Re-run all jobs" and "Re-run failed jobs"): a re-run keeps the old run's commit and
`ref=master` but would choose a tag with today's date, so the server's older-tag guard (date part only) would accept old
code as a newer release (a rollback of the live site; security review I-1). The gate fails with "a re-run is refused ...
dispatch a new run" and, when the run's commit is no longer the tip of master, "this run's commit is not the current tip of
master: dispatch a new run". If a run failed (a flaky step, an expired token), dispatch again.

### The dry run after the 3.0-7b pull request is merged (controller, with the owner's setup done)

Do not run it before the owner has run the setup script and the public line is committed on `master`.

1. Dry run as above. Both the gate and the signing job must pass; the downloaded files verify (`verify: OK`).
2. Negative check: `gh workflow run release.yml --repo sourav-dhar/shoonya-tp-studio --ref <any other branch> -f dry_run=false`
   (the branch must contain the workflow file). The gate stops at "Releases run from master, by hand" and the other jobs
   do not run.
3. Record both run ids in the session note. No real release is published by 3.0-7b: the first one is dispatched in
   3.0-8b2 with the owner's go.

## Rollback

The server's puller has a `rollback` command (backend runbook, "Frontend releases (pulled)"): it re-installs the previous
signed release. The GitHub release stays; the server skips a tag older than its current one outside `rollback`. A bad
release is replaced by dispatching a new one from a fixed commit, never by editing or re-uploading assets.

## Rotation (a new key on purpose)

1. The owner runs `bash scripts/release/setup-release-env.sh --rotate --skip-build-values`. A new key replaces the secret;
   its line is **appended** to `ops/release/allowed_signers` (the old line stays, so a release signed with the old key still
   verifies until the server's copy is updated).
2. The controller commits the appended line here and in the backend repository's `deploy/linode/frontend-release.allowed_signers`,
   installs the server's copy the same hour (backend runbook), and dispatches a dry run.
3. After the next real release has deployed, delete the old line in both files (a pull request each).

`sign.sh` refuses to sign with a key that is not in the committed file, so a rotation whose commit is not merged fails
at the signing job, before anything is published.

## Compromise (the key may have leaked)

K-100: there is no revocation list; a key stops being trusted when the server's copy of `allowed_signers` stops listing it.

1. Rotate as above, but **delete the old line at once** in both files and install the server's copy immediately: the server
   then refuses anything signed with the old key.
2. Look at the repository's releases and Actions runs for releases you did not dispatch; delete them. Look at the `release`
   environment's deployment history.
3. Rotate the GitHub login's credentials if the owner's account may have been used (OQ-A: the agents' tokens are the owner's).

## The API address and the mailbox (D17)

Both end up inside the public bundle (every visitor downloads it), so nothing here keeps them secret. They are repository
**secrets** only so that GitHub masks them in logs; the scripts never print them, and `check-build.sh` does not print the
origin even when it refuses. Release notes (written by `publish.sh`) name only the tag and the file names. Revisit with the
custom domain (parked item P4).

## Threat model

| Threat | Control | Residual |
|---|---|---|
| A push or PR to any branch ships to production | the key exists only in environment `release`, deployment branch `master` only, admins cannot bypass; the gate and the signing job refuse any ref but `master`; pull requests, including from forks, run only `ci.yml` (no secrets) | anyone who can merge to `master` and dispatch can release: today that is the owner's account, which agents also use (OQ-A; OQ-B of 3.0-9) |
| A workflow edited on a branch tries to reach the key | the environment's branch policy refuses a job from any ref but `master`; the secret exists nowhere else | none known |
| A tampered or truncated download, a malicious mirror | the server verifies the signature with a public key it holds in a root-owned file, then the checksum, then the archive | none known |
| Replay of an old signed release, or an old signed `SHA256SUMS` under a new tag | `SHA256SUMS` names the tag's own archive; `sign.sh` and `verify.sh` bind the tag; the server refuses a tag older than `current` outside `rollback`; `sign.sh` refuses a tag in the future | a signed release can be re-deployed by `rollback` only (an owner/controller action) |
| A compromised npm dependency in the build | the build job has no key and a read-only token; the signing job inspects the archive and re-checks it; smoke test and `check-build` catch gross breakage | the signature attests origin, not goodness: `K-133` (accepted; the live policy enforces `script-src 'self'` only, and `connect-src`/`img-src` are report-only there); Dependabot and review |
| CI green by a look-alike | `ci-green.sh` matches names exactly, from the GitHub Actions app, from `ci.yml` push and pull_request runs on the commit | a required check that does not exist yet is not required: 3.0-5 and 3.0-6b add `e2e-real` and `visual` to `ops/release/required-checks.json` |
| Replay by a re-run: an old run re-run keeps its old commit, gets today's date in its tag and passes the server's date-only older-tag guard | the gate refuses any run attempt but the first and any commit that is not the current tip of master; the signing job refuses a re-run too (I-1) | none known |
| The key leaks | namespace-restricted key (usable only for this release format); rotation in minutes; no other copy exists | a window until the server's file drops the key |
| Logs show the API origin or the mailbox | repository secrets (masked); the scripts print neither | both are inside the public bundle anyway (D17) |

## Troubleshooting

| Message | Meaning |
|---|---|
| gate: "a release is dispatched from master only" | wrong ref or event; dispatch with `--ref master` |
| gate: "a re-run is refused" / "not the current tip of master" | a re-run, or master moved after the dispatch: dispatch a new run |
| gate: "holds no signing key yet" | the owner has not run the setup script, or its public line is not committed on `master` |
| `ci-green: NOT GREEN unit(missing) ...` | CI has not run (or finished) on that exact commit: wait, or dispatch from a later commit; a push to `master` keeps its own run (K-55(b)) |
| gate: build values | `REACT_APP_BASE_URL` is not `https://host`: run the setup script again |
| sign: "RELEASE_SIGNING_KEY is empty" | the `release` environment has no key: run the setup script |
| `sign: the signing key is not listed in the committed allowed_signers file` | the secret and the committed line differ (a rotation not merged, or the secret was replaced by hand): re-run the setup script and commit the line |
| `publish: the tag already exists` | a release of this tag exists: dispatch again (a new minute gives a new tag) |
| the dry run is green but the artifact is missing | artifacts expire after 7 days |

## Public key fingerprint

Recorded by the controller after the owner's setup (`bash scripts/release/setup-release-env.sh --check` prints it):

`(not yet: the owner has not run the setup script)`
