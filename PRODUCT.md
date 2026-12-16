# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Three audiences reach the first page:
- **Annotators and reviewers** invited by the project owner. They label, edit and verify Kokborok and other Tripura-language text (question-answer pairs, summaries, translations, text audits). They return daily, work in long sessions and need to log in fast and trust the tool.
- **Contributors and community**: native speakers and volunteers who may be asked to join. They need to understand the mission and how to take part.
- **Researchers, funders and partners**: people judging the project. They need to see what the platform does and what data it produces.

The project owner (Sourav) also administers the platform: creates projects, imports datasets, manages annotators.

## Product Purpose

A self-hosted annotation and dataset platform for building Kokborok, Bangla and other Tripura-language datasets, forked from AI4Bharat's Shoonya (backend `shoonya-tp-core`, frontend `shoonya-tp-studio`). Success means annotators finish tasks quickly and accurately, and the project accumulates clean, verified text for training small and large language models in low-resource languages.

## Positioning

An annotation platform built for the languages of Tripura: Kokborok and 13 other local languages are first-class, per-language projects are one click, and it adds task types the upstream lacks (QA review and edit, summarization edit, and a text audit for mixed scripts, digits and junk glyphs). A general annotation tool does not offer these.

## Operating Context

Runs on the owner's own server (a Linode VM is planned), not AI4Bharat's. Annotators open it in a browser, often for hours. Content mixes Bengali script, Latin script and other scripts, so type must render these well. The annotation screen itself is Label Studio's own interface, embedded inside the app.

## Capabilities and Constraints

- Stack is fixed: React 18 (create-react-app), MUI 5 plus some legacy MUI 4 (`@material-ui/core`), `@mui/styles`, Redux, mui-datatables. The theme lives in `src/ui/theme/theme.js`; about 200 UI files sit under it.
- The first page today is the login screen (`/`, `Login.jsx`). There is no marketing page; one must be built.
- Project types and many labels come from the backend API.
- Label Studio frontend styling is separate from the MUI theme and must be restyled on its own.
- No real testimonials, partner logos, user counts or benchmark numbers exist. Dataset counts shown on the page must come from real data or be clearly marked as examples.
- Upstream Shoonya code is AI4Bharat's; changes stay in the fork and are tracked in `FORK_NOTES.md`.

## Brand Commitments

Product name is currently "Shoonya" (inherited); the fork's repos are named shoonya-tp-core and shoonya-tp-studio. A final product name has not been chosen. Open decision.

## Evidence on Hand

Real datasets in the running instance: Kokborok question-answer (2,514 items), English-Kokborok word pairs (4,210), SMOL sentence pairs. No testimonials, partners or published results. Do not fabricate them.

## Product Principles

1. The annotator's task comes first: speed, clarity and low eye strain beat decoration on every working screen.
2. Languages are first-class: scripts and language names are shown properly, never as an afterthought.
3. Show real work, not stock claims: use the platform's real tasks and data on the landing page.
4. The owner can keep extending it: the design system lives in a small set of tokens, not scattered overrides.

## Accessibility & Inclusion

Many annotators are not native English readers and use varied devices and connections. Keep contrast high, text legible at small sizes, mobile widths usable, and Bengali and Latin scripts rendering correctly.
