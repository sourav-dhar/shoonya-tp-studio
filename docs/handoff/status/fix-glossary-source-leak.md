---
task: fix-glossary-source-leak
title: The task screens sent each task's source text to AI4Bharat's glossary service
stage: 3.0
order: 250
depends: []
state: in-review
branch: fix/glossary-source-text-leak
pr: 56
merged:
released:
repo: frontend
---
Found while looking at the glossary panel. See `P-fix-glossary-source-leak-1` and `K-fix-glossary-source-leak-1`. PR 54 edits the two glossary dialogs, which this change makes unreachable.
