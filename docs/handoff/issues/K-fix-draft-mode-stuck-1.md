---
id: K-fix-draft-mode-stuck-1
title: A form with required questions cannot be saved as a draft until they are answered
date: 2026-12-23
task: fix-draft-mode-stuck
severity: medium
where: Label Studio's `submitAnnotation` (it runs `validate()` first), backend `projects/label_studio_jsx_files`
handled_by: not planned
status: open
---
## Issue
The Draft button goes through Label Studio's submit, which refuses while a required question has no answer, so a half-done task cannot be drafted. In the backend's registry the similarity rating, monolingual translation, translation editing, contextual translation editing and text auditing forms all have required questions. On an untouched task the rating, the empty translation box and the text auditing verdict (its preselection is not applied to a saved row) block; the editing forms block only once the prefilled text is removed. Nothing is lost: the answers stay on screen and auto-save goes on where it is enabled.
