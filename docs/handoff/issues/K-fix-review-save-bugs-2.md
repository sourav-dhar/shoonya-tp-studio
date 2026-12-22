---
id: K-fix-review-save-bugs-2
title: A stale second tab can still overwrite newer work by other actions than Draft
date: 2026-12-22
task: fix-review-save-bugs
severity: medium
where: `src/ui/pages/container/Label-Studio/` (LSF, ReviewLSF, SuperCheckerLSF, AllTaskLSF); backend `AnnotationViewSet.partial_update`
handled_by: not planned
status: open
---
## Issue
Draft now reads the row first and sends nothing when it has been submitted since the screen loaded it (a status check, so a little time remains between the read and the write). Not covered: Update, Revise, Accept, Validate, Reject and Skip from a stale tab; auto-save of a row whose stored status is `to_be_revised` or `rejected` (the server accepts it); a newer draft under an older one; a row submitted and sent back to the same status in between; the all-tasks screen. A complete fix needs the server to refuse a write whose `updated_at` is older than the row's.
