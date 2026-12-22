---
task: fix-schema-builder-flaky
title: Form builder tests timed out under coverage in master CI
stage: 3.0
order: 240
depends: []
state: in-review
branch: fix/schema-builder-flaky-tests
pr: 55
merged:
released:
repo: frontend
---
Two tests of `SchemaBuilder.test.jsx` passed the 30 s limit on a loaded CI runner (master run after PR 51). Test-only change: elements are found by text and label, and long option lists come from a preset.
