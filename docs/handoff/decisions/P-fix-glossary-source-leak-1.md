---
id: P-fix-glossary-source-leak-1
kind: planner
title: Every call to AI4Bharat's glossary service is blocked and the panel is off
date: 2026-12-22
task: fix-glossary-source-leak
status: decided
superseded_by: 
---
## Decision

The privacy guard blocks the whole host `glossary-api.ai4bharat.org`, not only its two write paths. `Glossary.jsx` renders a short "turned off" notice and mounts nothing while the guard blocks the search endpoint. The panel's code is kept (D12, phase 4).

## Why

The task screens mount the panel hidden, so it sent the task's source text as soon as a task was opened; the fork notes said this happened only when the panel was opened. With no search there is nothing to vote on or edit, and adding was already blocked.

## Consequences

Annotators have no glossary until the project has a glossary service of its own (a different host brings the panel back). `Add Glossary` and `Suggest an edit` cannot be reached. The live Content-Security-Policy still lists the glossary host in `connect-src` (report-only there); it can be removed in the backend repository's Caddyfile together with `e2e/support/csp.js`.
