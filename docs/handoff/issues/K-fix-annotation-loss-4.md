---
id: K-fix-annotation-loss-4
title: OCR: a formula mark inserted as the last keystroke is shown but not saved
date: 2026-12-22
task: fix-annotation-loss
severity: medium
where: `src/ui/pages/container/Label-Studio/LSF.jsx` (formula shortcut handler)
handled_by: not planned
status: open
---
## Issue
The handler assigns the textarea value directly, which React and Label Studio do not see; the stored text keeps the old value until something else is typed in the box.
