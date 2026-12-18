# Stage 3c: workspaces, organisation, admin

Stage 3c restyles the shared workspace and organisation page (`DetailsViewPage`), its tabs, settings and reports, and
the admin dashboard. It consumes the 3a contracts (`stage-3a.md`, "Contracts") and the members table of 3b-6. Each
card is one working session and writes its own plan (`docs/superpowers/plans/phase3/tasks/<id>.md`) with
`superpowers:writing-plans` first. Stage 3b's 3b-6 must be merged before 3c-1 starts; the rest of 3b may run in
parallel. The "Rules every 3b card follows" table in `stage-3b.md` applies here unchanged (characterize first,
re-auth, header search popups, date range, tabs, tab views, real backend, near-duplicates). Line counts are `wc -l` on
`master` at `1d7f6acc`; paths are relative to `src/ui/pages/` unless they start with `src/`, `e2e/` or `e2e-real/`.
Session lengths include about 1.5 hours of fixed overhead (task plan, a CI visual run, preview `--reset`, up to
three review rounds, about 20 minutes of CI). If a task's own plan estimates more than 6 hours, the session splits
the card before coding and records the split in `PHASE3-STATUS.md` and `DECISIONS.md`. Screenshot and axe roles follow
D15 (pending; default roles 5 and 1, and 6 and 1 for the two views only role 6 may open).

**Changes to the inventory's breakdown (section 5), with reasons:**
- 3c-2 and 3c-3 also adopt `ReauthDialog`: `Tabs/Annotators.jsx` (413), `Tabs/ManagersTable.jsx` (343) and
  `Tabs/WorkspaceSetting.jsx` (96) use the same Login-API re-auth with `window.alert` (found by grep while planning;
  the inventory listed 8 files, there are 11). 3c-2 rises from complexity 3 to 4.
- 3c-4 (two report screens of about 800 lines each, complexity 5) is split into 3c-4a (workspace reports) and 3c-4b
  (organisation reports), so each stays one session.
- 3c-2 deletes the dead `Tabs/AnnotatorsTable.jsx` (302) and `Tabs/SettingsTable.jsx` (19).

**Order:** 3c-1, then 3c-2, 3c-3, 3c-4a, 3c-4b in any order; 3c-5 and 3c-6 depend only on stage 3a and may run any
time after it (3c-6 after 3c-5).

**What the pages contain today** (`DetailsViewPage.jsx:330-500`, by `pageType`): workspace tabs Projects
(`ProjectTable`), Members (`Annotators`), Managers (`ManagersTable`), Reports (`WorkspaceReports`), Analytics (a menu of
Task, Meta, Advance, Performance; 3d-6, 3d-7); organisation tabs Workspaces (`Workspaces` → `WorkspaceTable`), Members
(`Members` → `MembersTable`), Invites (`Invites`), Reports (`OrganizationReports`), Organization Settings
(`OrganizationSettings`). Route access since 3a-3: workspace routes roles 4, 5, 6; organisation 5, 6; admin 5, 6.

New views added by this stage (ids are permanent; role 5 only, D15 default: role 1 cannot open these pages):

| id | path | tab | card |
|---|---|---|---|
| `my-organization-members` | `/my-organization/{org.main}` | Members | 3c-1 |
| `workspace-members` | `/workspaces/{workspaces.kok-text}` | Members | 3c-2 |
| `workspace-managers` | `/workspaces/{workspaces.kok-text}` | Managers | 3c-2 |
| `workspace-settings-advanced` | `/workspaces/{workspaces.kok-text}/workspacesetting` | Advanced | 3c-3 |
| `my-organization-settings` | `/my-organization/{org.main}` | Organization Settings | 3c-3 |
| `workspace-reports` | `/workspaces/{workspaces.kok-text}` | Reports | 3c-4a |
| `my-organization-reports` | `/my-organization/{org.main}` | Reports | 3c-4b |
| `admin-users` | `/admin` | User Details | 3c-6 |

---

## 3c-1: Workspace and organisation page shell, workspace list

| | |
|---|---|
| Goal | `DetailsViewPage` (the shell both pages share), the workspace list and the add-workspace dialog in Atlas; tab sets and create request unchanged. |
| Depends on | 3b-6 (members table and dialogs), 3a-3b (`PageHeader`) |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3c-1-details-shell` |
| Decisions | none |

**Files in scope.** `component/common/DetailsViewPage.jsx` (702: 31 hex, settings gate 295-297, tabs 330-500, panels
500-700, local `TabPanel`), `container/Workspace/WorkSpaceList.jsx` (34), `WorkSpaceDetails.jsx` (139, local
`TabPanel`), `container/Organization/MyOrganization.jsx` (17), `component/Tabs/Workspaces.jsx` (13), `Members.jsx`
(31), `component/Workspace/AddWorkspaceDialog.js` (103).

**Out of scope.** The tab panels' own tables (`ProjectTable`, `Annotators`, `ManagersTable`: 3c-2; reports: 3c-4a,
3c-4b; analytics: 3d-6, 3d-7); `WorkspaceTable` (already on the skin from 3a-6).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `DetailsViewPage.test.jsx` | `workspace tabs` / `organisation tabs` | the two lists above, in order |
| | `panel buttons per page type and role` (`test.each` 4, 5, 6) | "Add New Annotation Project", "Add New Collection Project", "Add Members to Workspace", "Invite Users to Organisation", "Assign Managers", add-workspace: present or absent as today |
| | `the organisation title and creator come from the signed-in user's organisation` | not from the URL id (today) |
| | `the settings button shows for roles 4, 5, 6` | today's gate is always true (`:295-297`); after 3a-3 only those roles reach the page |
| `AddWorkspaceDialog.test.jsx` | `creating posts /workspaces/` | `{ organization, workspace_name, is_archived, public_analytics }` as today |
| `e2e/details-pages.spec.js` (mocked) | `role 6 switches every workspace and organisation tab` | each panel mounts with no unmatched request |

**Restyle work.** `PageHeader` (workspace or organisation name as h1, "Created by" as subtitle, settings and add
actions); tab bar like 3b-2; panel action rows per DESIGN; 31 hex literals to tokens; `common/TabPanel`;
`AddWorkspaceDialog` on `AppDialog` with `FormSection`.

**`fix:` items.** None expected. The always-true settings gate is harmless behind the 3a-3 guard; keep it in
`KNOWN-ISSUES.md` (K-2) as **pinned** (the code is unchanged), do not rewrite it in a restyle commit.

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `workspaces`, `workspace-details`, `my-organization` and
`my-organization-members` (new) for role 5; 360 px and 32 px root on `workspace-details` and `my-organization`;
keyboard through tabs and panel actions. Visual: `workspaces`, `workspace-details`, `my-organization`,
`my-organization-members`. Real backend: `e2e-real/workspaces.spec.js` `owner creates a workspace (unique name) from
the organisation page and sees it in the list`.

**Risks and traps.** One shell, two pages: every test runs for both `pageType`s. The org page reads the signed-in
user's organisation, so `/my-organization/<other id>` shows your own (pinned, not changed).

**Preview checklist.** As `owner`: organisation page, every tab, add a workspace; as `manager`: workspace `kok-text`,
every tab; `/#/workspaces` lists the main organisation's seeded workspaces (`kok-text`, `bengali-text`, `archived`,
`empty`), never "Neighbour workspace (seed)".

**Rollback.** Revert the PR.

---

## 3c-2: Workspace projects, members and managers tabs

| | |
|---|---|
| Goal | The three workspace tables on the skin, their re-auth flows on `ReauthDialog`, every request unchanged; dead tab files removed. |
| Depends on | 3c-1, 3a-5 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3c-2-workspace-tabs` |
| Decisions | D9 |

**Files in scope.** `component/Tabs/ProjectTable.jsx` (368), `Annotators.jsx` (493, re-auth 413), `ManagersTable.jsx`
(425, re-auth 343); delete `Tabs/AnnotatorsTable.jsx` (302) and `Tabs/SettingsTable.jsx` (19) after a zero-importer
grep.

**Out of scope.** `AddUsersDialog` (3b-6).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `ProjectTable.test.jsx` | `columns and rows from W <id>/projects/` | as today; archived project row as today |
| `Annotators.test.jsx` | `members from W <id>/members/` / `removing a member re-authenticates then posts removemembers/` / `removing a frozen user posts remove_frozen_user/` / `wrong password alerts (today)` | exact bodies |
| `ManagersTable.test.jsx` | `managers from list-managers/` / `assign posts assign_manager/` / `unassign re-authenticates then posts unassign_manager/` / `wrong password alerts (today)` | exact bodies |

**Restyle work.** 3a-6 skin, `RoleChip`, `EmptyState` ("No projects in this workspace yet"); dialogs on `AppDialog`.

**`fix:` items.**
- `fix(3c-2): wrong password is an inline error` (D9), in both files.

**Owner decisions.** D9 (default).

**Acceptance.** Tests green; `grep -rn "window.alert" component/Tabs/Annotators.jsx component/Tabs/ManagersTable.jsx`
prints nothing; axe clean on `workspace-details`, `workspace-members`, `workspace-managers` (role 5); 360 px fits.
Visual: those three. Real backend: `e2e-real/workspaces.spec.js` adds `owner adds nolang to Empty workspace (seed)
and removes them with the password` (reserved `nolang`, `empty`; restored).

**Risks and traps.** Risk 9; frozen users have their own remove path: keep it separate.

**Preview checklist.** As `owner` on `kok-text`: Projects (archived project marked), Members (frozen user shown),
Managers; remove `nolang` from `empty` after adding with a wrong then right password.

**Rollback.** Revert the PR; the deleted dead files return with it.

---

## 3c-3: Workspace and organisation settings

| | |
|---|---|
| Goal | Workspace settings (basic and advanced) and organisation settings in Atlas; archive on `ReauthDialog`; save requests unchanged. |
| Depends on | 3c-1, 3a-7 |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3c-3-settings` |
| Decisions | D9 |

**Files in scope.** `container/Workspace/WorkspaceSettingTabs.jsx` (93, tabs Basic, Advanced, local `TabPanel`),
`component/Tabs/BasicWorkspaceSettings.jsx` (235), `WorkspaceSetting.jsx` (192: re-auth 96, `#2C2799` button 183),
`OrganizationSettings.jsx` (63).

**Out of scope.** Anything that changes `is_archived` semantics.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `BasicWorkspaceSettings.test.jsx` | `saving puts W <id>/` | exact body |
| `WorkspaceSetting.test.jsx` | `archive re-authenticates then posts archive/` / `wrong password alerts (today)` / `download requests download_all_projects?workspace_id=` | |
| `OrganizationSettings.test.jsx` | `saving puts O <id>/` | exact body (`EditOrganization`) |

**Restyle work.** `PageHeader` with a back link to the workspace; `FormSection`/`FormActions`; the indigo button
becomes a token danger or primary button by meaning; `common/TabPanel`.

**`fix:` items.**
- `fix(3c-3): wrong password is an inline error` (D9).

**Owner decisions.** D9 (default).

**Acceptance.** Tests green; no `#2C2799` in scope; axe clean on `workspace-settings`, `workspace-settings-advanced`,
`my-organization-settings` (role 5). Visual: those three. Real backend: `e2e-real/workspaces.spec.js` adds `owner
archives a workspace created for the test`.

**Risks and traps.** Archive is reversible only by an admin on the backend: the dialog copy says so.

**Preview checklist.** As `manager`: `kok-text` settings, rename and save, then restore; Advanced: download all
projects; archive dialog with a wrong password (cancel after). As `owner`: Organization Settings save.

**Rollback.** Revert the PR.

---

## 3c-4a: Workspace reports

| | |
|---|---|
| Goal | The workspace reports tab in Atlas with `DateRangeField`; report and e-mail requests unchanged. |
| Depends on | 3c-1, 3a-9 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3c-4a-workspace-reports` |
| Decisions | none |

**Files in scope.** `component/common/WorkspaceReports.jsx` (808; `react-date-range`; `ColumnList`).

**Out of scope.** The workspace Analytics menu (3d-6, 3d-7).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `WorkspaceReports.test.jsx` | `each report type posts its endpoint` (`test.each`) | `W <id>/project_analytics/`, `user_analytics/`, as today, with the default range |
| | `the date range changes the body` / `send by e-mail posts send_user_analytics/` / `schedule posts /functions/schedule_project_reports_email` | exact bodies |
| | `columns follow ColumnList` | |

**Restyle work.** `DateRangeField` (the library CSS import goes); controls in a `FormSection`; table on the skin;
`Snackbar` messages unchanged.

**`fix:` items.** None expected.

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `workspace-reports` (new, role 5); 360 px fits; keyboard through the
controls. Visual: `workspace-reports`. Real backend: `e2e-real/reports.spec.js` adds `manager loads the user report
for Kokborok text (seed), 15 Aug to 12 Dec 2026` (read-only).

**Risks and traps.** Risk 7 (date-range CSS); e-mail sending needs Mailpit in the preview (no real mail). The
report mails are Celery tasks on the `reports` queue: the preview worker consumes it (3.0-2), the live server does not
until D16 is applied (`KNOWN-ISSUES.md` K-40); without it the live "e-mail" buttons show success and nothing arrives.

**Preview checklist.** As `manager`: Reports tab of `kok-text`, range Aug-Dec 2026, each report type; send by e-mail
and see it in Mailpit.

**Rollback.** Revert the PR.

---

## 3c-4b: Organisation reports and preferred workspace

| | |
|---|---|
| Goal | The organisation reports tab in Atlas with `DateRangeField`; Users, Project and Payment report requests unchanged. |
| Depends on | 3c-1, 3a-9 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3c-4b-organisation-reports` |
| Decisions | none expected (see Payment below) |

**Files in scope.** `component/Organization/OrganizationReports.jsx` (819: radios `ProjectReports`, `UsersReports`,
`PaymentReports` around 93-180 and 394-493), `prefered_workspace.jsx` (397).

**Out of scope.** Backend report generation.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `OrganizationReports.test.jsx` | `each radio and report type posts today's request` (`test.each`) | `O <id>/project_analytics/`, `user_analytics/`, `quality_reports/`, `send_user_analytics/` bodies as the code builds them |
| | `Payment shows "Payment Reports will be e-mailed to you shortly"` | after the request |
| `prefered_workspace.test.jsx` | `choosing workspaces changes the request` | |

**Restyle work.** As 3c-4a.

**`fix:` items.** None expected.

**Owner decisions.** None, unless the Payment report fails on the real backend (backend support is not verified,
inventory 2.4): then record it in `KNOWN-ISSUES.md` and ask whether to hide the radio (new D-number in `DECISIONS.md`).

**Acceptance.** Tests green; axe clean on `my-organization-reports` (new, role 5); 360 px fits. Visual:
`my-organization-reports`. Real backend: `e2e-real/reports.spec.js` adds `owner loads the organisation user report`
and `owner requests the payment report without a server error`.

**Risks and traps.** Risk 7; the e-mailed reports need the `reports` queue (as 3c-4a, D16); the report-type logic at 422-464 has mixed `&&`/`||` precedence: pin it, do not
"tidy" it.

**Preview checklist.** As `owner`: each radio, Aug-Dec 2026; the payment message; mail in Mailpit.

**Rollback.** Revert the PR.

---

## 3c-5: Admin dashboard (task and annotation details; queue tab per D18)

| | |
|---|---|
| Goal | The admin dashboard tabs in Atlas, the JSON viewers themed from tokens, a network failure reported, and the Queued Tasks tab hidden while its endpoint cannot work (D18). |
| Depends on | stage 3a (3a-6 skin, 3a-5 `TabPanel`) |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3c-5-admin-dashboard` |
| Decisions | D18 (default: hide the Queued Tasks Status tab) |

**Files in scope.** `container/Admin/DashBoard.jsx` (83, tabs Task Details, Annotation Details, User Details,
Queued Tasks Status; local `TabPanel`), `TaskDetails.jsx` (266, 18 hex, `react-json-tree`), `AnnotationDetails.jsx`
(190, 18 hex). `QueuedTasksDetails.jsx` (364) is only pinned and hidden, not restyled.

**Out of scope.** User Details (3c-6); making the queue endpoint work (a backend task: Flower is not configured).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `DashBoard.test.jsx` | `four tabs in order` | |
| `TaskDetails.test.jsx` | `a found task shows its JSON` / `404 shows "Task not found"` / `500 shows "Something went wrong"` | `GET /task/<id>/` |
| `AnnotationDetails.test.jsx` | `annotations for a task id` | `GET /task/<id>/annotations/` |
| `QueuedTasksDetails.test.jsx` | `a 500 from /tasks/get_celery_tasks shows today's result` | what the tab renders on the 500 the backend always returns (`tasks/utils.py:36-42`: `int(os.getenv("FLOWER_PORT"))` raises `TypeError`, only `RequestException` is caught; no stack runs Flower) |

**Restyle work.** Lookup field and button as a `FormSection`; `react-json-tree` theme object built from tokens
(replaces the Monokai hex); `common/TabPanel`.

**`fix:` items.**
- `fix(3c-5): a network failure is reported`: a rejected request shows an error message (today nothing; inventory 2.5).
- `fix(3c-5): the Queued Tasks tab is hidden while the queue cannot be read` (D18): three tabs; the tab test changes
  with `Characterization-change: D18 hides a tab whose endpoint always fails`.

**Owner decisions.** D18 default: hide the tab and keep `KNOWN-ISSUES.md` K-41 open; it returns when the backend can
read the queue (Flower configured, or the endpoint reads Celery directly).

**Acceptance.** Tests green; no hex literal left in the two JSON files; axe clean on `admin` (role 5); JSON tree text
pairs at 4.5:1. Visual: `admin`. Real backend: `e2e-real/admin.spec.js` `admin looks up a seeded task and sees its
JSON` (task id read through the API).

**Risks and traps.** Risk 14 (JSON tree colours carry type meaning: keep strings, numbers, keys distinguishable).

**Preview checklist.** As `admin`: look up a task id of `qa-published` (from its task table), then a missing id;
Annotation Details for the same id; three tabs, no Queued Tasks Status.

**Rollback.** Revert the PR; the tab returns (still failing).

---

## 3c-6: Admin users and the user-edit dialog

| | |
|---|---|
| Goal | The admin user table and edit dialog in Atlas; the demotion warning no longer a blocking `alert()`; requests unchanged. |
| Depends on | 3c-5 |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3c-6-admin-users` |
| Decisions | D9 (applied to the demotion warning) |

**Files in scope.** `container/Admin/UserDetail.jsx` (568), `UserInfo.jsx` (127, local `TabPanel`),
`EditProfile.jsx` (277, role select and `alert()` at 216).

**Out of scope.** `container/UserManagement/EditProfile.jsx` (3a-8, a different file).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `UserDetail.test.jsx` | `columns` | Id, Email, UserName, First, Last, Languages, Participation, Role, Active, Actions |
| | `search narrows rows` | |
| `EditProfile.test.jsx` (admin) | `saving patches edit_user_details/` | exact body |
| | `choosing a lower role alerts (today)` | `window.alert` with today's warning text |

**Restyle work.** Table on the skin with `RoleChip`; dialog on `AppDialog` with `FormSection`; labelled role select.

**`fix:` items.**
- `fix(3c-6): the demotion warning is shown in the dialog` (D9 spirit): choosing a lower role shows the same text as
  an inline warning (`role="alert"`), no `window.alert`; saving still works.

**Owner decisions.** None beyond D9.

**Acceptance.** Tests green; no `alert(` in `container/Admin`; axe clean on `admin-users` (new, role 5) with the
dialog open (mocked). Visual: `admin-users`. Real backend: `e2e-real/admin.spec.js` adds `admin edits nolang's first
name and restores it`.

**Risks and traps.** Role changes on the live server are real: the warning must stay visible before saving.

**Preview checklist.** As `admin`: User Details, search `nolang`, edit, lower a role: the warning shows inline; cancel.

**Rollback.** Revert the PR.
