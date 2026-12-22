---
id: K-fix-annotation-loss-2
title: Label Studio adds a text box's configured value again when it reopens a saved row
date: 2026-12-22
task: fix-annotation-loss
severity: medium
where: `src/ui/pages/container/Label-Studio/annotationSave.js`
handled_by: not planned
status: pinned
---
## Issue
A TextArea with value="$x" comes back serialized as [saved, prefill]. entriesToSave therefore sends only the first entry for such a box. Do not remove that cut, and do not give an audio or OCR box a value without changing entriesToSave: it would cut the box to one entry again.
