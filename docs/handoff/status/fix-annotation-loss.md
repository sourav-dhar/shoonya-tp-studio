---
task: fix-annotation-loss
title: Two data-loss bugs on the Label Studio task screens: Save skipped, Shift+D/V/F eating capitals
stage: 3.0
order: 220
depends: []
state: in-review
branch: fix/annotation-data-loss
pr: 50
merged:
released:
repo: frontend
---
Outside the phase 3 cards. Saves PATCH the row Label Studio was given (`annotationSave.js`), not the row matched by result ids. Open follow-ups: issues `K-fix-annotation-loss-1` to `-5`; the owner counts the stored formula marks before an export is trusted.
