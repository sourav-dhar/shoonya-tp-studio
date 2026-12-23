---
id: K-core-pin-1
title: The Pull Size a person chose goes back to the default when the project's details arrive
date: 2026-12-23
task: core-pin
severity: low
where: `TaskTable.jsx` (the effect that ends with `setPullSize(ProjectDetails.tasks_pull_count_per_batch * 0.5)`)
handled_by: not planned
status: open
---
## Issue
The effect runs on every new `frozen_users` array, so on every answer of `GET /projects/<id>/`, and sets the list back
to half of the project's batch. The page reads the project more than once while it opens and again after a pull, so a
size chosen early is dropped without a word and the next pull takes the default (seen on the real stack: 15 chosen,
`num_tasks: 5` sent, the sixth record not given). `SuperCheckerTasks.jsx` sets its size the same way (not measured).
`e2e-real/forms/support/project.js` chooses until the choice stays. Fix: set the default only when
`tasks_pull_count_per_batch` changes.
