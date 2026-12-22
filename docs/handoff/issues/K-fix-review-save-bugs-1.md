---
id: K-fix-review-save-bugs-1
title: Review and super check rows that were skipped may hold the notes string instead of their answers
date: 2026-12-22
task: fix-review-save-bugs
severity: high
where: annotation rows on the server (`result` of annotation types 2 and 3)
handled_by: owner
status: open
---
## Issue
Until this fix, Skip on the review and super check screens sent the notes as `result`, and no notes. The fix stops new damage only. A damaged row has a JSON string where a list belongs; count them with a read-only query before any export is used, for example `select annotation_type, count(*) from tasks_annotation where annotation_type in (2, 3) and jsonb_typeof(result) = 'string' group by 1;`. The annotator's own row was not touched by this bug, and a damaged row that was saved again holds a list again. Do not repair rows without looking at them.
