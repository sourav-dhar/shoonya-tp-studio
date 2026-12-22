---
id: P-phonetic-typing-1
kind: planner
title: Phonetic typing runs in the browser from rules, behind one asynchronous candidates() interface
date: 2026-12-22
task: phonetic-typing
status: decided
superseded_by: 
---
## Decision

Roman typing becomes Bengali or Devanagari by rules on the page (`src/utils/phonetic/`): jsAvroPhonetic for Bengali
(vendored, MPL 1.1), a small table of our own for Hindi. Every engine is `candidates(word, {previous, k}) ->
Promise<string[]>`; the rules return one candidate and another engine (a model) can replace them without touching a
screen. No model is added. On by default for Bengali (and the Tripura dialects) and Devanagari languages, offered but
off where the script is not certain, not offered (nothing ever converted) for Roman-script and other-script targets.

## Why

The owner approved rules in the browser: no server, no typed text leaving the device. The service the screens pointed
at does not exist.

## Consequences

The word is rewritten in the field itself, so what is shown is what is saved. Transliteration suggestions
(`@ai4bharat/indic-transliterate`) are gone; pull request #4, which sends the typed word to AI4Bharat's service, is
superseded (parked item P1 is answered by this). The package stays in `package.json` until a lockfile change is made
for another reason.
