---
id: K-fix-draft-mode-stuck-2
title: All-tasks screen: Delete does not read the answer; fixed types' submit still reloads, or is stopped by the box check
date: 2026-12-23
task: fix-draft-mode-stuck
severity: medium
where: `src/ui/pages/container/Label-Studio/AllTaskLSF.jsx` (`onDeleteAnnotation`, `onSubmitAnnotation`), `LSFAPI.js` (`deleteAnnotation`)
handled_by: not planned
status: open
---
## Issue
Found by reading the code; not changed. A refused Delete still takes the row off the screen. On fixed project types, a new annotation is stopped by "Please select labels for all boxes" unless every answer is a box label; one that is sent reloads even when refused, and on project stages 1 and 3 it is sent as `accepted`, not `labeled`. Custom forms are not affected by the last two since this task. Update of a saved row has no button; it sends the notes of the task's first row. Before a button is added: an annotator row re-sent as `labeled` sets its task back to annotated, even a reviewed one.
