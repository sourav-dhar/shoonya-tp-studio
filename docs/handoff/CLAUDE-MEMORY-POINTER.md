# Claude memory pointer for phase 3

A new Claude conversation knows where to start only if its persistent memory says so. Claude's memory is keyed by the
directory a session starts in: this project's memory lives with sessions started in **`<workspace>`** (the directory
that holds the `shoonya` folder with the repositories, `<repo>/../..`), so start every phase-3 session there (review M16).
`<workspace>` and `<repo>` stand for absolute paths on the owner's machine: this file is public and holds none, the
controller writes them into the memory file, which is local. The controller of each session makes
sure that memory holds exactly the entry below (file name `shoonya-phase3-handoff.md`) and the
index line under it. Update this file and the memory together when the entry point or a rule changes. The entry
carries no task state (that is `docs/handoff/status/`) and no private facts.

## Memory file `shoonya-phase3-handoff.md`

```markdown
---
name: Shoonya phase 3 handoff
description: Where a Shoonya phase-3 session (restyle of the logged-in frontend) starts and the rules it follows
type: project
---
Shoonya phase 3 restyles the logged-in frontend (fork sourav-dhar/shoonya-tp-studio) to the Language Atlas
design without changing behaviour; annotation screens are phases 4-5. Sessions start in <workspace>
(this memory is keyed by that directory).

Start every session at <repo>/docs/handoff/README.md, then run scripts/handoff-check.sh (it prints the NEXT: line,
computed from docs/handoff/status/, and writes docs/handoff/generated/) and read the newest note in
docs/handoff/sessions/.

Rules:
- One task = one fresh session = one branch phase3/<task-id>-<slug> = one PR. The task's own plan is written
  first with superpowers:writing-plans into docs/superpowers/plans/phase3/tasks/<task-id>.md.
- Characterization tests first (green on unchanged code); fix: commits separate from style: commits.
- Opus at high effort for planning; Sonnet at high effort for reviews (scoped to the change) and for execution;
  Opus at extra-high effort only when the owner asks (for example the final whole-application review).
- gh: always pass --repo sourav-dhar/shoonya-tp-studio (or shoonya-tp-core) and --base master.
- Owner decisions D1-D19 are pending with defaults (table in docs/handoff/generated/PHASE3-STATUS.md); ask one at a
  time at the task that needs them; merge only after the owner says "merge".
- Both repos are public: no server address, email, key path, cloud id or secret in any file, commit or PR.
  Private facts: <repo>/../PRIVATE-HANDOFF.md (outside git). Postponed questions:
  <repo>/../PARKED-ITEMS.md.
- Decisions and issues are files, never rows: npm run handoff:new -- decision|owner|design|issue --task <task-id>
  (ids P-<task>-<n>, D-<task>-<n>, K-<task>-<n>); DECISIONS.md and KNOWN-ISSUES.md are frozen; read the full tables
  with npm run handoff:index (docs/handoff/generated/, git-ignored, never committed). A change to an old row is an
  overlay file with its id. Details: docs/handoff/decisions/README.md.
- End every session: update only your task's docs/handoff/status/<task-id>.md (merged is derived; never edit
  PHASE3-STATUS.md), record decisions and issues as files (above) and write a session note from
  docs/handoff/sessions/TEMPLATE.md.
```

## Index line for `MEMORY.md`

```markdown
- [Shoonya phase 3 handoff](shoonya-phase3-handoff.md) — start at frontend-repo/docs/handoff/README.md; one task per session; rules
```
