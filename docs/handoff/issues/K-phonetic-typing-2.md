---
id: K-phonetic-typing-2
title: The Hindi table and the on-by-default languages have not been checked by native speakers
date: 2026-12-22
task: phonetic-typing
severity: low
where: `src/utils/phonetic/hindi.js`, `src/utils/phonetic/languages.js`
handled_by: not planned
status: open
---
## Issue

The Devanagari rules are our own typed-phonetic table: nothing is guessed, so an unwritten "a" inside a word must be
typed ("karanaa"). Marathi, Nepali, Maithili, Bodo, Dogri, Sanskrit and Konkani use the same table; Bishnupriya and the
dialects use Avro. Assamese (no ৰ or ৱ in the rules), Manipuri, Halam, Orang, Reang, Jamatia, Noatia, Uchai, Kashmiri
and Sindhi are offered but off until a speaker confirms the script (parked item P2). Ask annotators, then correct in a
small pull request. Also not tried: a real Android or iOS keyboard (composition was tested with Chromium's input
protocol only).
