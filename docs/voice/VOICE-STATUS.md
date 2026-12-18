# Voice status

NEXT: V0-2 device run by the owner (docs/voice/device-checklist.md); V0-1 and V0-2 are in review

Read order for a voice session: `docs/handoff/README.md`, this file (the `NEXT:` line), the newest session note, the
task's card in `docs/voice/tasks/<id>.md`, the spec sections the card cites (`docs/voice/voice-design-spec.md`), then
`docs/handoff/KNOWN-ISSUES.md` and `docs/handoff/TESTING.md`. The plan is `docs/voice/voice-implementation-plan.md`.

| Task | Title | Repo | Depends on | State | Branch | PR | Merged sha | Released | Notes |
|---|---|---|---|---|---|---|---|---|---|
| V0-1 | Spike: LS field hook | frontend | none | in-review | voice/v0-1-lsf-hook-spike | #12 | | | findings: `docs/voice/spike-v0-1.md` |
| V0-2 | Spike: capture lab, devices | frontend | V0-1 | in-review | voice/v0-2-device-lab | | | | lab and automated tests done; phone matrix open (`docs/voice/spike-v0-2-devices.md`); D-V4 at the end |
| V1-B0 | Backend tests in CI | backend | none | todo | voice/v1-b0-backend-ci | | | | |
| V1-B1 | `assist` app: models and additive migrations | backend | V1-B0 | todo | voice/v1-b1-assist-models | | | | |
| V1-B2 | Policy, consent and project-settings API | backend | V1-B1 | todo | voice/v1-b2-policy-consent-api | | | | D-V1 |
| V1-B3 | Clip upload, storage, playback, delete | backend | V1-B2 | todo | voice/v1-b3-clip-upload-storage | | | | D-V3 |
| V1-B4 | Suggestions, events and drafts API | backend | V1-B3 | todo | voice/v1-b4-suggestions-events | | | | |
| V1-B5 | Linking to final text, retention, withdrawal jobs | backend | V1-B4 | todo | voice/v1-b5-linking-retention | | | | |
| V1-B6 | Export and report commands | backend | V1-B5 | todo | voice/v1-b6-export-report | | | | |
| V1-O1 | Deploy: headers, volume, limits, backups, runbook | backend (deploy) | V1-B3 | todo | voice/v1-o1-deploy | | | | D-V2, D-V3 |
| V1-F1 | Core: target, insert, slash trigger, state machine | frontend | V0-1 | todo | voice/v1-f1-core | | | | |
| V1-F2 | Engines and capture: Web Speech, record-only, conflict probe | frontend | V0-2, V1-F1 | todo | voice/v1-f2-engines-capture | | | | D-V2, D-V4 |
| V1-F3 | API client, upload queue, outbox | frontend | V1-F1 | todo | voice/v1-f3-api-client | | | | |
| V1-F4 | Voice bar and draft card (Atlas) | frontend | V1-F2, V1-F3 | todo | voice/v1-f4-voice-bar-draft | | | | |
| V1-F5 | Consent, permission and error states, slash menu | frontend | V1-F4 | todo | voice/v1-f5-consent-errors-slash | | | | D-V1 (copy) |
| V1-F6 | Integrate into the annotator screen; e2e, axe, CSP | frontend | V1-F5; V1-B2 to B4 merged | todo | voice/v1-f6-lsf-integration | | | | flips the OCR-shortcut pin test |
| V1-R1 | Staged rollout, device checks, measurement start | both (ops) | all V1 cards, V1-O1 installed | todo | voice/v1-r1-rollout | | | | D-V2, D-V5 |

V2 to V4 outlines: `docs/voice/tasks/V2-*.md`, `V3-*.md`, `V4-*.md`.

## Open owner decisions (voice)

| ID | Default | Asked at | State |
|---|---|---|---|
| D-V1 | opt-in per person, three switches, private storage, no public release without a separate decision | before V1-B2 merges | pending |
| D-V2 | Chrome speech service for standard Bengali, Hindi, English only, with the browser-speech consent switch | before V1-F2 merges | pending |
| D-V3 | local volume, 40 GB quota, encrypted off-box copy | before V1-B3 merges | pending |
| D-V4 | text over audio on phones that cannot do both | end of V0-2 | pending |
| D-V5 | 10% hold-out for 4 weeks | V1-R1 | pending |
| D-V6 | no server engine by default; evaluate off-box first | before V2-1 | pending |
| D-V7 | dialect hint off | before V2-5 | pending |

Full wording: spec section 10 (`docs/voice/voice-design-spec.md`).

States as in Phase 3: `todo`, `planning`, `in-progress`, `in-review`, `merged`, `released`, `blocked`.
