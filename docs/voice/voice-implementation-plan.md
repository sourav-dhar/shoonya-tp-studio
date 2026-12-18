# `/voice` dictation: implementation plan

Companion to `voice-design-spec.md` (the design is binding; section numbers below refer to it). Written 2026-12-18 by
the planning session (Opus, extra-high effort). Public-repo safe: no secrets, server addresses, host names or e-mail
addresses; private facts stay in `/Users/sourav/Workspace/shoonya/PRIVATE-HANDOFF.md`.

**Where these files will live.** After the owner approves, the first commit of V0-1 copies this folder into the
frontend repo as `docs/voice/` (spec, this plan, `tasks/`, and a new `docs/voice/VOICE-STATUS.md` built from the table
in section 3), so voice work uses the same handoff system as Phase 3. Backend cards point to those files by path.

## 1. How to work (inherits the Phase 3 rules)

The rules of `docs/handoff/README.md` in the frontend repo apply unchanged:

- **One task = one fresh session = one branch = one pull request.** Read order for a voice session: the frontend
  `docs/handoff/README.md`, `docs/voice/VOICE-STATUS.md` (the `NEXT:` line), the newest session note, the task's card in
  `docs/voice/tasks/<id>.md`, the spec sections the card cites, `docs/handoff/KNOWN-ISSUES.md`, `TESTING.md`.
- **The task's own plan first.** An Opus subagent at extra-high effort (`model: "opus"`, `effort: "xhigh"`) writes
  `docs/voice/tasks/<id>-plan.md` from the card with the `superpowers:writing-plans` skill against the code as it is that
  day, and lists every place where the code disagrees with the card. A plan over 6 hours splits the card first.
- **Tests first.** The card's failing tests are committed before the code that makes them pass
  (`test(<id>): failing …`, then `feat(<id>): …`); a pre-existing bug fixed on the way is its own `fix(<id>): …` commit
  with its own failing-then-passing test; a test that pins today's behaviour is `test(<id>): pin …`.
- **Execution** (edits, commands, builds, test runs): Sonnet subagents at high effort (`model: "sonnet"`,
  `effort: "high"`). **Review** before every PR: a fresh Opus subagent at extra-high effort gets the card, the diff and
  the spec (not the implementer's conclusions); at most three review rounds.
- Commit trailers name the model that made the commit (`Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` for
  execution, `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` for plans and reviews; frontend `DECISIONS.md`
  P-27).
- `gh` must always get `--repo` (the bare command resolves to AI4Bharat's upstream; frontend README "Traps"); PRs use
  `--base master`. Never push to `master`; the controller session opens PRs after review; merge only after the owner
  says "merge".
- Before every commit, scan the staged diff for IP addresses, host names, `@` addresses and key paths.
- Test counts only grow (`docs/handoff/test-baseline.json` once 3.0-1 exists); new files are lint-clean; the bundle
  budget is raised only with a `DECISIONS.md` line.
- Backend branches use the same names in `shoonya-tp-core`; in that repo the directory `deploy/linode` and a branch of
  the same name exist, so use `refs/heads/<branch>` where git could be ambiguous.
- Backend tests run with the docker-compose test stack (`docker compose -f docker-compose-test.yml run --rm web python
  manage.py test assist shoonya_backend --noinput`), never against a real database; after V1-B0 they also run in CI.

## 2. Phases, exits and effort

| Phase | Cards | Exit criteria | Sessions |
|---|---|---|---|
| **V0 spike** | V0-1, V0-2 | `e2e/voice-lsf-contract.spec.js` green: text inserted by the layer reaches `POST /annotation/` (shape A) and `PATCH /annotation/<id>/` (shape B) on the real LSF 1.4.0 build, also after Add and after a task change; the OCR-shortcut trap pinned; capture lab works in Chromium with fake media; device matrix filled on at least desktop Chrome and one Android phone; D-V4 answered | 2 (plus about 1 hour of the owner's phone time) |
| **V1 MVP** | V1-B0 … V1-B6, V1-O1, V1-F1 … V1-F6, V1-R1 | every card's acceptance; owner pilot week without integrity incidents; 4-week measurement started; spec 7.4 evaluated at the end of the window | 15 (16 if B3 or F2 splits) |
| **V2** | V2-1 … V2-8 | one server engine working end to end behind the flag; iOS and Firefox dictate through the server; reviewer and super-checker screens; report page; offline outbox; CPU-engine benchmark decided | 9 |
| **V3** | V3-1 … V3-5 | TM and glossary suggestions share the draft card with hold-out measurement; one more project type with voice; dialect hints only where measured better | 7 |
| **V4** | V4-1 … V4-4 | a fine-tuned model per variety beats the standard-Bengali scaffold on held-out speakers by the agreed margin; served behind the server engine; release governance agreed | 6-10 (plus GPU hours; starts only after 10-50 h of kept audio per variety) |

## 3. Card index (V0 and V1 in full in `tasks/`; V2+ outlines in `tasks/` too)

| ID | Title | Repo | Branch | Depends on | Decisions | Session | Card |
|---|---|---|---|---|---|---|---|
| V0-1 | Spike: find, write and submit the LS translation field | frontend | `voice/v0-1-lsf-hook-spike` | none (best after 3.0-1) | none | 4.5-5.5 h | `tasks/V0-1.md` |
| V0-2 | Spike: capture lab and device matrix | frontend | `voice/v0-2-capture-lab` | V0-1 | D-V4 asked at the end | 5-6 h + owner device time | `tasks/V0-2.md` |
| V1-B0 | Backend tests in CI | backend | `voice/v1-b0-backend-ci` | none | owner adds the check to the required list | 2.5-3.5 h | `tasks/V1-B0.md` |
| V1-B1 | `assist` app: models and additive migrations | backend | `voice/v1-b1-assist-models` | V1-B0; wave-6 and dialect branches merged | none | 4-5 h | `tasks/V1-B1.md` |
| V1-B2 | Policy, consent and project-settings API | backend | `voice/v1-b2-policy-consent-api` | V1-B1 | D-V1 (consent text) | 4.5-5.5 h | `tasks/V1-B2.md` |
| V1-B3 | Clip upload, storage, playback, delete | backend | `voice/v1-b3-clip-upload-storage` | V1-B2 | D-V3 | 5.5-6.5 h (split allowed) | `tasks/V1-B3.md` |
| V1-B4 | Suggestions, events and drafts API | backend | `voice/v1-b4-suggestions-events` | V1-B3 | none | 3.5-4.5 h | `tasks/V1-B4.md` |
| V1-B5 | Linking to final text, retention, withdrawal jobs | backend | `voice/v1-b5-linking-retention` | V1-B4 | none | 5-6 h | `tasks/V1-B5.md` |
| V1-B6 | Export and report commands | backend | `voice/v1-b6-export-report` | V1-B5 | none | 4.5-5.5 h | `tasks/V1-B6.md` |
| V1-O1 | Deploy: headers, volume, limits, backups, runbook | backend (deploy) | `voice/v1-o1-deploy` | V1-B3 (B4-B6 before the live install) | D-V2, D-V3 | 4.5-5.5 h + owner go | `tasks/V1-O1.md` |
| V1-F1 | Core: target, insert, slash trigger, state machine | frontend | `voice/v1-f1-core` | V0-1 | none | 5-6 h | `tasks/V1-F1.md` |
| V1-F2 | Engines and capture: Web Speech, record-only, conflict probe | frontend | `voice/v1-f2-engines-capture` | V0-2, V1-F1 | D-V2, D-V4 | 5.5-6.5 h (split allowed) | `tasks/V1-F2.md` |
| V1-F3 | API client, upload queue, outbox | frontend | `voice/v1-f3-api-client` | V1-F1 (API shapes from spec 5.5) | none | 4-5 h | `tasks/V1-F3.md` |
| V1-F4 | Voice bar and draft card (Atlas) | frontend | `voice/v1-f4-voice-bar-draft` | V1-F2, V1-F3; 3a-1 kit (soft) | none | 5-6 h | `tasks/V1-F4.md` |
| V1-F5 | Consent, permission and error states, slash menu | frontend | `voice/v1-f5-consent-errors-slash` | V1-F4; 3a-5 `AppDialog` (soft) | D-V1 (copy) | 5-6 h | `tasks/V1-F5.md` |
| V1-F6 | Integrate into the annotator screen; e2e, axe, CSP | frontend | `voice/v1-f6-lsf-integration` | V1-F5; V1-B2 … B4 merged | none | 5.5-6.5 h (split allowed) | `tasks/V1-F6.md` |
| V1-R1 | Staged rollout, device checks, measurement start | both (ops) | `voice/v1-r1-rollout` | all V1 cards, V1-O1 installed | D-V2, D-V5 | 3-4 h + pilot week | `tasks/V1-R1.md` |
| V2-1 … V2-8 | see `tasks/V2-*.md` (outlines) | | | V1 | D-V6, D-V7 | | |
| V3-1 … V3-5 | see `tasks/V3-*.md` (outlines) | | | V2 (parts) | | | |
| V4-1 … V4-4 | see `tasks/V4-*.md` (outlines) | | | data volume | | | |

Every card: plan and review by **Opus at extra-high effort**, execution by **Sonnet at high effort**.

## 4. Order and milestones

Critical path: V0-1 → V0-2 → (V1-B0 → B1 → B2 → B3 → B4 → B5 → B6) ∥ (V1-F1 → F2 → F3 → F4 → F5) → V1-F6 → V1-O1
install → V1-R1. The backend chain and the frontend chain run in parallel (different repos, different files); F3 and F4
code against the API shapes of spec 5.5 with mocks, and F6 needs B2-B4 merged.

| Milestone | After | What the owner can do |
|---|---|---|
| M0 | V0-1, V0-2 | watch the contract spec prove the hook; try the capture lab on a phone; answer D-V4 |
| M1 "owner can dictate on the preview" | B1-B4, F1-F4, F6 minimal | on the local preview, dictate a Bengali passage into a seeded translation task, insert it, submit, see the clip in the Django admin |
| M2 "ready for annotators" | B5, B6, F5, F6, O1 | consent, errors, record mode, export and report work; the live host allows the microphone |
| M3 "pilot" | R1 stage 1 | owner pilot week on the live server |
| M4 "measured" | R1 stages 2-3 | hold-out window, `voice_report` against spec 7.4 |

## 5. How this fits Phase 3 (no collisions, best order)

Phase 3 restyles the logged-in interior and leaves the annotation screens (Label Studio) to phases 4-5
(`docs/superpowers/specs/2026-12-18-phase3-design.md`, "Non-goals"). `/voice` lives in `LSF.jsx` and a new
`src/voice/` folder, so no Phase 3 card edits the same component files. Shared ground and how to handle it:

| Shared thing | Phase 3 card that changes it | Rule for voice cards |
|---|---|---|
| CI jobs, test-count and coverage ratchets, lint baseline, bundle budget (`.github/workflows/ci.yml`, `docs/handoff/test-baseline.json`, `scripts/bundle/budget.json`) | 3.0-1 | Voice frontend cards land **after 3.0-1** so they are measured by the ratchets; each bumps the counts; `src/voice/` is lazy-loaded with `LSF` (already a lazy route), so the main bundle does not grow |
| Preview stack, seed, pinned backend (`scripts/preview.sh`, `ops/ci/core-ref`, seed with the reserved `bn-mono-translation` project) | 3.0-2, 3.0-3 | V1 previews use the Phase 3 preview; V1-F6 adds a voice-enabled translation project to the seed through its own small seed PR or creates one in the test (TESTING.md rule P-24); the pin bump to a backend with `assist` is its own PR that re-records fixtures (P-12) |
| `e2e/support/mockApi.js`, fixtures | 3.0-4a/4b (role mode) | voice specs use the legacy `mockApi(page, { fixtures })` mode, which stays unchanged (P-10) |
| `e2e-real` job | 3.0-5 | after the pin bump, one real-backend voice spec (settings + upload with a tiny WebM header + delete) |
| Axe and layout ratchets, `e2e/routes.js` views | 3.0-6a/6b | voice axe runs **scoped to `[data-voice-root]`** inside `e2e/voice.spec.js`; no LS route is added to `e2e/routes.js` (its pre-existing violations are phase 4-5 work); no visual baseline for LS screens |
| `playwright.config.js`, CSP harness (`e2e/support/csp.js`, `cspServer.js`) | 3.0-1, 3.0-6 | voice adds two projects and one header; rebase on the latest config |
| `AppDialog`, `Snackbar`, Jest kit (`renderWithProviders`, `mockHttp`, `setViewportWidth`) | 3a-5, 3a-1 | the consent dialog uses `AppDialog` when 3a-5 is merged, otherwise MUI `Dialog` with the same props and a `KNOWN-ISSUES` row "adopt AppDialog"; Jest tests use the 3a-1 kit when present, else `jest.mock` of the axios instance |
| Tokens and `DESIGN.md` | 3a-2b (Operate values) | voice adds only `tokens.voice.recording` and one pair; rebase if 3a-2b lands first |
| `KeyButton.jsx` (landing) | none (landing is finished) | V1-F4 adds a backwards-compatible `...rest` pass-through, landing tests unchanged |

**Recommended order across both plans:** Stage 3.0 (pipeline: 3.0-1 to 3.0-6b) first, because voice relies on its
ratchets, preview, seed and real-backend job. Then **V0-1 and V0-2 alongside 3a-1 and 3a-2a** (no shared files). The
backend V1 chain (B0-B6) can run at any time in parallel (backend repo). Frontend V1-F1 to F4 alongside 3a-2b to 3a-4;
**V1-F5 after 3a-5** (dialog); **V1-F6 after 3.0-6b** and after the backend pin bump; V1-O1 install and V1-R1 before 3b
starts, so annotators get voice while the project screens are being restyled. Phase 4 (LS restyle) must keep
`e2e/voice-lsf-contract.spec.js` green and inherits the voice bar as the first Atlas component inside the annotation
screen.

## 6. Rollout, rollback, monitoring

| Stage | Who | Settings | Length | Go/no-go evidence |
|---|---|---|---|---|
| 0. Dark launch | nobody | `VOICE_ENABLED=false` on the server; frontend release with voice code | until O1 installed | `/assist/tasks/<id>/voice/` answers `enabled:false` everywhere |
| 1. Owner pilot | owner + 1 translator | `VOICE_ENABLED=true`; one test project `auto` | 1 week | device checklist (spec 8.5) done; no integrity incident; daily `voice_report` clean |
| 2. Small group | 3-5 Bengali translators + 1 dialect project (record) | those projects `auto`, `holdout_percent=10`, `holdout_until=+4 weeks` | 4 weeks | spec 7.4 report at the end; weekly check of errors and disk |
| 3. General | all Bengali, Hindi, English translation projects; dialect and Tripura projects in record mode | hold-out off after the window (or kept at 5% if the owner wants ongoing measurement) | ongoing | monthly report |

Rollback: project `mode=off` (instant, per project) or `VOICE_ENABLED=false` (instant, everything); frontend release
rollback with the puller (3.0-8) if the UI misbehaves; migrations are additive and stay. Monitoring: the daily
`voice_report --since yesterday` (run by beat or by the owner), 4xx/5xx on `/assist/` in the gunicorn access log, the
disk check added to the backup freshness timer, and a weekly read of discard and conflict rates by browser.

## 7. Owner actions and decisions schedule

| When | Action |
|---|---|
| Before V0-1 | approve this plan and the spec (or mark changes) |
| End of V0-2 | answer D-V4 with the device results; lend a phone for 30-60 minutes |
| Before V1-B2 merges | answer D-V1 (consent and governance); approve the consent text |
| Before V1-B3 merges | answer D-V3 (storage and backups) |
| Before V1-F2 merges | answer D-V2 (Chrome speech service) |
| V1-B0 merged | add the backend test job to the required checks (D8 pattern) |
| V1-O1 install | give the go for the server change (Caddy, volume, environment); create the two secrets (`VOICE_HOLDOUT_SECRET`, `VOICE_SPEAKER_SECRET`) in the server's environment file from your own terminal |
| V1-R1 | answer D-V5 (hold-out); pick the pilot project and translators; run the device checklist with the controller |
| Before V2-1 | answer D-V6 (server engine) |
| Before V2-5 | answer D-V7 (dialect hint) |

## 8. V2+ outlines (one short card each in `tasks/`)

| ID | Title | Repo | Notes |
|---|---|---|---|
| V2-1 | Server ASR plumbing: engine interface, `asr` Celery queue and worker, `NullEngine`/`FakeEngine`, transcribe and transcript routes | backend | spec 4.5; tests with `FakeEngine` |
| V2-2 | Engines: OpenAI-compatible HTTP and Sarvam adapters | backend + deploy | D-V6; egress row in the runbook; secrets only in the server environment |
| V2-3 | Server engine in the browser: record → upload → transcribe → draft; iOS Safari and Firefox dictation | frontend | "Transcribing…" state; `wait_ms` |
| V2-4 | Reviewer and super-checker screens: shape-B targeting, own dictation, play the annotator's recordings | both | consent clause for reviewers listening; links per stage |
| V2-5 | Dialect hint mode (collapsed standard-Bengali hint, insert on tap) | both | D-V7; hold-out arms on dialect projects |
| V2-6 | Report API and Operate-style report page | both | after Phase 3 table skin (3a-6) and chart palette (3b-7) |
| V2-7 | Full offline outbox (IndexedDB) and "N waiting" badge | frontend | flush on `online`, `visibilitychange`, start |
| V2-8 | CPU engine benchmark on the server and the Mac (100 owner clips) | backend/ops | CER, WER, RTF, RAM under app load; decision record |
| V3-1 | Generic suggestion providers; the draft card becomes the shared suggestion card; `/tm`, `/glossary` commands | both | reuses `Suggestion`, `SuggestionEvent`, `AssistAssignment` |
| V3-2 | Translation-memory fuzzy search (Bengali `pg_trgm` test first) | backend | rapidfuzz re-rank; hold-out arms |
| V3-3 | Glossary term suggestions | both | after D12 (glossary moves to phase 4) |
| V3-4 | Dialect hints from evaluated models | backend | evaluation harness on kept dialect pairs; licence checks (MMS is NC) |
| V3-5 | Multi-field targeting: QA, conversation, summary, audit | frontend | focused-field target resolution |
| V4-1 | Training export pipeline: speaker-held-out splits, datasheets, transcoding off the server | backend/ops | builds on V1-B6 |
| V4-2 | Fine-tune runs per variety on RunPod | ops | Omnilingual CTC-300M, Whisper LoRA, IndicConformer candidates |
| V4-3 | Self-hosted inference behind the server engine, gated per variety by measured CER | backend/ops | CPU int8 or on-demand GPU |
| V4-4 | Community governance and release process | owner + docs | D-V1 follow-up; licence; withdrawal after release |

## 9. Status table to create as `docs/voice/VOICE-STATUS.md` (first commit of V0-1)

```
# Voice status
NEXT: V0-1 (docs/voice/tasks/V0-1.md)

| Task | Title | Repo | Depends on | State | Branch | PR | Merged sha | Released | Notes |
|---|---|---|---|---|---|---|---|---|---|
| V0-1 | Spike: LS field hook | frontend | none | todo | voice/v0-1-lsf-hook-spike | | | | |
| V0-2 | Spike: capture lab, devices | frontend | V0-1 | todo | voice/v0-2-capture-lab | | | | D-V4 at the end |
| V1-B0 … V1-R1 | (one row each, as in plan section 3) | | | todo | | | | | |

## Open owner decisions (voice)
| ID | Default | Asked at | State |
| D-V1 … D-V7 | (spec section 10) | | pending |
```

States as in Phase 3: `todo`, `planning`, `in-progress`, `in-review`, `merged`, `released`, `blocked`.
