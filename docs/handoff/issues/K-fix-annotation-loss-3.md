---
id: K-fix-annotation-loss-3
title: Audio review: Draft refuses to save a review with every segment filled
date: 2026-12-22
task: fix-annotation-loss
severity: high
where: `src/ui/pages/container/Label-Studio/ReviewLSF.jsx` (the segment counter in the update handler)
handled_by: fix-review-save-bugs
status: resolved in fix-review-save-bugs
---
## Issue
The counter looks for curr.type === "relation" where it means the other rows, so it counts no text boxes: Draft sends nothing and shows "Please fill the annotations for every segment/region". Seen with a temporary Playwright spec against the mocked API; not changed by this fix.
