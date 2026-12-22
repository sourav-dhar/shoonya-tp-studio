---
id: K-fix-glossary-source-leak-1
title: A hidden panel still runs its effects: the glossary sent task text on every task open
date: 2026-12-22
task: fix-glossary-source-leak
severity: high
where: `src/ui/pages/container/Label-Studio/{LSF,ReviewLSF,SuperCheckerLSF}.jsx` (`display: none` around `<Glossary>`)
handled_by: not planned
status: resolved in fix-glossary-source-leak
---
## Issue

The three task screens keep `<Glossary>` mounted and hide it with `display: none`, so anything it does on mount runs for every task. Restoring a glossary (or adding another panel there) must not send task content before the user asks. The mocked e2e specs that open task screens without their own block for that host were also sending fixture text to the live service (legacy `mockApi` mode blocks nothing).
