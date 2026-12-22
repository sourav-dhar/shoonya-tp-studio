---
id: K-fix-review-save-bugs-4
title: The annotator screen loads the notes box on its own, from the task's first row
date: 2026-12-22
task: fix-review-save-bugs
severity: medium
where: `src/ui/pages/container/Label-Studio/LSF.jsx` (the parent component's `fetchAnnotation` effect)
handled_by: not planned
status: open
---
## Issue
The notes box is filled by a second request, with the notes of `data[0]`, which need not be the row being written; a save before that answer arrives, or with another person's notes in the box, stores the wrong notes. Found by reading the code; not reproduced, not changed.
