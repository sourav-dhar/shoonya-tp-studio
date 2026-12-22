---
id: K-fix-review-save-bugs-4
title: The annotator screen fills the notes box from the task's first row, which need not be the row written
date: 2026-12-22
task: fix-review-save-bugs
severity: medium
where: `src/ui/pages/container/Label-Studio/LSF.jsx` (the parent component's `fetchAnnotation` effect)
handled_by: not planned
status: open
---
## Issue
The notes box is filled by a second request, with the notes of `data[0]`. Since fix-review-save-bugs nothing is auto-saved before that request has answered, and a save sends no notes while the box is empty only because it was not filled. Still open: the server lists an annotator's own row first, but for a person who is also the task's reviewer or super checker the order is not set, so another row's notes can be shown and then stored. Found by reading the code; not reproduced.
