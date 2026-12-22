---
id: K-phonetic-typing-1
title: On a 360 px phone Label Studio's Next, Skip and Update are covered and cannot be pressed
date: 2026-12-22
task: phonetic-typing
severity: medium
where: `src/ui/pages/container/Label-Studio/LSF.jsx` (the `lsf-controls` row) and Label Studio's own top bar
handled_by: not planned
status: open
---
## Issue

Seen in screenshots of the production build at 360 x 740, with and without the phonetic toolbar: the screens' control
row overflows its box and what follows covers it, so Draft is visible but Next is not, and Label Studio's Update and
Skip lie outside the visible width. Related to the 360 px note of the voice spike (pull request #12). The toolbar is
drawn above the overflowing row so that a press on it cannot reach a covered button; the layout itself is not changed
(phases 4-5).
