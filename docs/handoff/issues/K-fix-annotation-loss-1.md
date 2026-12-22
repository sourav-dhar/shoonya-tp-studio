---
id: K-fix-annotation-loss-1
title: Stored answers and notes of non-OCR projects may hold formula marks typed by Shift+D, V, F
date: 2026-12-22
task: fix-annotation-loss
severity: high
where: annotation rows on the server (result and the three notes fields)
handled_by: owner
status: open
---
## Issue
Until this fix, Shift+D, V and F inserted \\dropcap{}, \\sqrt{} and \\footnote{} instead of the capital letter in every project type. The fix stops new damage only. Count the affected rows with a read-only query (result and notes of projects whose type does not contain OCR) before any export is used. A mark can be real text in an OCR project, so never strip them without looking.
