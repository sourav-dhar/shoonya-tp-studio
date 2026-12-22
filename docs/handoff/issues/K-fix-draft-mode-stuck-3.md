---
id: K-fix-draft-mode-stuck-3
title: The super check screen's notes crash for a reader when the reviewed task has no super check row
date: 2026-12-23
task: fix-draft-mode-stuck
severity: low
where: `src/ui/pages/container/Label-Studio/SuperCheckerLSF.jsx` (`setNotes`, `superCheckerAnnotation.supercheck_notes`)
handled_by: not planned
status: open
---
## Issue
Found by reading the code; not reproduced. For someone without a super check row of their own (a manager), `setNotes` reads `supercheck_notes` of a row that may not exist, so the task does not load. The super checker assigned to a task has that row.
