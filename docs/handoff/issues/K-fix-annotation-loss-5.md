---
id: K-fix-annotation-loss-5
title: Other ways the task screens can lose or miss a write (seen, not changed)
date: 2026-12-22
task: fix-annotation-loss
severity: medium
where: `src/ui/pages/container/Label-Studio/` (ReviewLSF, SuperCheckerLSF, LSF)
handled_by: not planned
status: open
---
## Issue
Super check Update re-serializes the annotation and so drops the labels added by addLabelsToBboxes. Auto-save does not include text still being typed in a focused box. Review and super check auto-save have no guard for stored answers the form cannot show (the annotator screen has one). The delete handler of the annotator screen still matches rows by the first result id (the button is not shown). All of these except the first are from reading the code or predate this fix. Since fix-review-save-bugs, review and super check auto-save leave a row alone when the form cannot show one of its answers; "Clear All Mergings" on those screens does not check.
