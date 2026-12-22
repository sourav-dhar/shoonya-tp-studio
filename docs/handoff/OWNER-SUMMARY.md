## Owner decisions (D8 and D14 decided, the rest pending)

**Owner decisions on the 3.0-3a plan, 2026-12-19 (defaults accepted):** `owner` stays a superuser (P-53, K-58); the split into 3.0-3a and 3.0-3a2 stands (P-52); K-57 (role-6 list errors) stays pinned as today's behaviour and is asked again at 3b-1; passwords are generated into the git-ignored `ops/preview/.state/accounts.local.json` and CI generates its own per-run passwords (P-49).

**Owner instruction, 2026-12-19:** the restyle cards of stage 3a may start once 3.0-3a and 3.0-3b are merged (with the
split of P-52 that includes 3.0-3a2, which 3.0-3b needs anyway); the rest of stage 3.0 (3.0-2b, 3.0-4a onwards) runs
in parallel with them.

Asked one at a time, at the task named, with the default and its consequence (`README.md`, "Asking the owner for a
go"). The default applies in the plans until the owner answers. Full text and outcomes: `DECISIONS.md`.

| ID | Default | Asked at | State |
|---|---|---|---|
| D8 | Branch protection on both forks (PR plus required checks) | start of 3.0, before 3.0-1 (applied in 3.0-9) | **decided 2026-12-18: yes**; applied in 3.0-9 once the six checks exist, nothing applied before |
| D14 (review Q2) | Pin one backend sha in `ops/ci/core-ref` for preview, recorder and `e2e-real`; bump by a small PR (initial pin `7b3bcb30`) | before 3.0-2a merges (question text in `tasks/3.0-2.md`) | **decided 2026-12-19: A** (a pinned sha, starting at `7b3bcb30`; `ops/ci/core-ref` created by 3.0-2a) |
| D15 (review Q3) | Screenshots and axe on roles 5 and 1 (6 and 1 for role-6-only views); role 6 covered by Jest and mocked e2e | before 3.0-4b merges | pending (new) |
| D10 | Commit PNG baselines, two roles, 1440 and 390 px (96 at first, about 185 by the end of 3d) | before 3.0-6b merges | pending |
| D13 (review Q1) | Release once per stage (plus urgent fixes) by dispatch from `master` | before 3.0-7 merges | pending (new); the default is implemented by 3.0-7b (P-135) |
| D17 (review Q5) | Accept the API hostname and mailbox in public assets; keep them as repository secrets so logs mask them | before 3.0-7 merges | pending (new); the default is implemented by 3.0-7b (P-135) |
| D3 | Client-side route guard mirroring the backend, "Not available for your role" page | 3a-3 | pending |
| D4 | One navigation table for desktop and mobile (roles 1-3, 4, 5-6 as tabled) | 3a-3 | default applied in 3a-3.1 (#39) |
| D7 | Keep the Help link, labelled "Shoonya (AI4Bharat) FAQ" | 3a-3 | default applied in 3a-3.1 (#39) |
| D9 | One accessible re-auth dialog instead of `window.alert`, same calls | 3a-5 | pending |
| D5 | `/edit-profile` redirects to your profile; duplicate deleted after a release | 3a-8 | pending |
| D11 | Replace the two hard-coded super-checker PINs with the password check | 3b-6 | pending (new) |
| D19 | Fix the Remove buttons so each tab removes from its own list for roles 4, 5, 6 | 3b-6 | pending (new) |
| D16 (review Q4) | Add the `reports` queue to the live default worker in a small backend PR | before 3c-4a | pending (new) |
| D18 (review Q6) | Hide the always-failing Queued Tasks Status tab | 3c-5 | pending (new) |
| D2 | Hide automate model options with no working service | 3d-4 | pending |
| D1 | Remove the dead "Create Dataset & Project" entry and route (404), file out of the bundle | 3d-5 | pending |
| D6 | Analytics use the signed-in user's organisation | 3d-6a | pending |
| D12 | Move the glossary components to phase 4 | 3d-8 | pending (new) |
