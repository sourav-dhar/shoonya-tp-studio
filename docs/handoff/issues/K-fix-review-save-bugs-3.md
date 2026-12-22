---
id: K-fix-review-save-bugs-3
title: Some submits still go on as if saved when the server refuses them
date: 2026-12-22
task: fix-review-save-bugs
severity: high
where: `src/redux/actions/api/LSFAPI/LSFAPI.js` (`postAnnotation` returns nothing), `LSF.jsx` (submit and Skip), `AllTaskLSF.jsx` (submit and Update)
handled_by: not planned
status: open
---
## Issue
The first submit of a new annotation, the annotator screen's Skip and the all-tasks screen's Update and submit do not look at the answer: they reload or open the next task, so a refused save is lost without a word. Found by reading the code; not reproduced, not changed.

Since fix-draft-mode-stuck the all-tasks Update reads the answer.
