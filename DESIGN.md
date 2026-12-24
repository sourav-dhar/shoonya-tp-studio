---
name: Shoonya TP Studio, Language Atlas
description: "One forest-green map of Tripura's languages with one card beside it, in three tabs, Kokborok, Bengali and the other languages."
colors:
  forest-sheet: "#0F4C3A"
  forest-deep: "#0A3629"
  forest-lift: "#17634C"
  contour-green: "#2FA37A"
  ochre: "#E6A532"
  vermilion: "#E4572E"
  water-tint: "#BFE3E0"
  paper: "#E9F4F2"
  ink: "#0B1F1A"
  white: "#FFFFFF"
  field-border: "#667770"
  field-placeholder: "#5B6B65"
  field-error: "#C62828"
typography:
  display:
    fontFamily: "\"Bricolage Grotesque Variable\", \"Anek Bangla Variable\", \"Noto Sans Chakma\", sans-serif"
    fontSize: "clamp(2.75rem, 4.3vw, 4.25rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "\"Bricolage Grotesque Variable\", \"Anek Bangla Variable\", \"Noto Sans Chakma\", sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  title:
    fontFamily: "\"Bricolage Grotesque Variable\", \"Anek Bangla Variable\", \"Noto Sans Chakma\", sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.2
  lede:
    fontFamily: "\"Roboto\", \"Anek Bangla Variable\", \"Noto Sans Chakma\", sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.45
  body:
    fontFamily: "\"Roboto\", \"Anek Bangla Variable\", \"Noto Sans Chakma\", sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "\"Bricolage Grotesque Variable\", \"Anek Bangla Variable\", \"Noto Sans Chakma\", sans-serif"
    fontSize: "1rem"
    fontWeight: 700
rounded:
  sm: "4px"
  md: "12px"
spacing:
  "0-5": "4px"
  "1": "8px"
  "1-5": "12px"
  "2": "16px"
  "3": "24px"
  "4": "32px"
  "5": "40px"
  "6": "48px"
  "8": "64px"
  "10": "80px"
components:
  main-button:
    backgroundColor: "{colors.ochre}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "8px 28px"
    height: "56px"
  line-button:
    backgroundColor: "transparent"
    textColor: "{colors.white}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "4px 18px"
    height: "44px"
  line-button-hover:
    backgroundColor: "{colors.forest-sheet}"
  language-card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "20px 20px 22px"
  language-name-current:
    backgroundColor: "{colors.ochre}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
  auth-card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "40px"
  login-sheet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    padding: "32px"
    width: "420px"
  login-submit:
    backgroundColor: "{colors.forest-sheet}"
    textColor: "{colors.white}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
  login-submit-hover:
    backgroundColor: "{colors.forest-deep}"
  join-panel:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "24px"
---

# Design System: Shoonya TP Studio, Language Atlas

## Overview

**Creative North Star: "One map, one card"**

The first screen is one map and one card. The words and the one call to act sit on the left, India and then Tripura fill the middle, and on the right three tabs (Kokborok, Bengali, Other languages) carry a paper card that says whatever the map is showing. A line runs from the place on the map to the card. One language is read at a time: the card, the highlighted name, the selected tab and the lit place are always the same one. Below, a short "How to take part" and the footer note on the figures.

The system is a map's, not an app's. Colour is spent on meaning (the place, the current language, the call to act), type is large and confident, and the page stays quiet: no decoration that carries nothing. Working surfaces (the login sheet, the auth cards, dialogs, the language card) are paper, a cool pale-water light, and carry ink text. The authenticated app interior is not yet restyled and inherits this world through restraint; its legacy theme values are outside this system (see Do's and Don'ts).

**Key Characteristics:**
- One forest-green ground; the page is never cream.
- One place on the map, one card, one highlighted name, moving together.
- Kokborok has its own tab, first; it is never listed under "other".
- No own-script names until a speaker has confirmed them.
- Two-ring keyboard focus that reads on both forest and paper.
- Real data only: counts come from the data file, never typed into copy.

## Colors

A cool, saturated green-and-water palette with two warm signals. Hex values are the normative source in `src/ui/theme/tokens.js`; `src/index.css` mirrors them as `--color-*` custom properties and `tokens.test.js` fails if they drift.

### Primary
- **Forest Sheet** (#0F4C3A): The page ground below the map, India on the map, the MUI primary, the login submit fill, the hover fill of the outlined button and of a language name, and the text and outline colour of secondary buttons on paper (Close).
- **Deep Forest** (#0A3629): The ground of the first screen (the sea around India), the tour control's fill, MUI primary dark and the avatar, the page scrollbar track. The darkest ground; text on it clears 11:1.
- **Forest Lift** (#17634C): Tripura on the landing map, a step above the country around it. Graphic only, with white town names on it (7.2:1).

### Secondary
- **Contour Green** (#2FA37A): The outline of India, the footer rule, the page scrollbar thumb, the contour rings of the auth pages. Graphic only.
- **Ochre** (#E6A532): The "for you" signal. The Join button, the line under the selected tab, the highlighted language name, the step numerals, the ring around Tripura on the national map, the outer focus ring, text selection fill.

### Tertiary
- **Vermilion** (#E4572E): Kokborok, the one language with data, across the map. Graphic only.
- **Water Tint** (#BFE3E0): The place of a language still waiting for its first annotators (the other languages, and Sylheti).

### Neutral
- **Paper** (#E9F4F2): Working surfaces (language card, login sheet, auth cards, join panel), light text on forest (lede, tabs, names, notes, footer), the outline of Tripura and the pointer. Derived from the water tint, not a warm cream.
- **Ink** (#0B1F1A): Text on paper, on ochre and on water tint; the inner focus ring; the selection text.
- **White** (#FFFFFF): Headlines, button labels and town names on forest; MUI primary contrast text.
- **Field Border** (#667770): Input outline on paper and white (4.21:1, a 3:1 UI component).
- **Field Placeholder** (#5B6B65): Placeholder text, the single global value (5.00:1 on paper, 5.62:1 on white).
- **Field Error** (#C62828): Error label, message and border on paper (5.00:1); MUI error main.

### Contrast, computed from the tokens
White on forest 9.93, on deep forest 13.35. Paper on forest 8.83, on deep 11.88. Ochre on forest 4.63, on deep 6.23. Ink on paper 15.25, on water 12.47, on ochre 7.99. Forest on paper 8.83, on water 7.22. Contour on deep 4.22, on forest 3.14. Vermilion on paper 3.28, on deep 3.63, on forest 2.70. Every pairing the pages use is declared in `tokens.pairs` and asserted by `tokens.test.js`.

### Named Rules
**The Graphic-Only Vermilion Rule.** Vermilion is a fill, never a text colour, and never alone on forest (2.70:1): on the map it is bounded by the paper outline of the state.

**The Ochre-On-Forest Rule.** Ochre is text only on forest or deep forest (4.63 and 6.23). On paper it is 1.91:1, so it is never text, rule or icon there.

**The Cool Paper Rule.** Paper is a pale-water light (#E9F4F2). Cream is retired as a page ground. The page itself is the forest sheet; paper is for working surfaces and for light text on forest.

**The Fixed Placeholder Rule.** The theme sets one global placeholder colour (#5B6B65), valid on paper and white. It is 1.77:1 on forest and 2.38:1 on deep forest. Every shipped field sits on paper; a field placed on a dark ground must override the placeholder (and the field border) for that ground.

**The Colour Names A Place Rule.** On the map a colour keys a place, with the card saying which: Kokborok vermilion, Sylheti water tint, Khas Bangla ochre, Noakhali contour green, Chittagonian paper with a dashed ring (an influence), the other languages water tint.

## Typography

**Display Font:** Bricolage Grotesque Variable (with Anek Bangla Variable, Noto Sans Chakma, sans-serif)
**Body Font:** Roboto (with Anek Bangla Variable, Noto Sans Chakma, sans-serif)
**Label Font:** same stack as display

**Character:** A heavy, slightly quirky grotesque for everything that is lettering on the sheet, paired with plain Roboto for reading. The Bengali and Chakma faces are in every stack so scripts render correctly and never fall to a system face. All faces are self-hosted from `@fontsource` packages (no Google Fonts requests, and the landing and sign-in pages make no request to any AI4Bharat host; see the privacy notes in `FORK_NOTES.md`). Roboto is loaded at 300, 400, 500 and 700.

### Hierarchy
- **Display** (800, clamp(2.75rem, 4.3vw, 4.25rem) from 1200px, 2.75rem in the three columns below that, min(clamp(2.5rem, 11.5vw, 4rem), 14vw) stacked; 0.98, -0.035em): The landing headline only.
- **Card name** (800, 2.5rem, 2.125rem below 1200px, 1.05, -0.025em): The language on the card.
- **Headline** (700, 2.25rem, 1.1, -0.01em): "How to take part". Login sheet and join panel titles use 1.75rem. Auth card titles are 800 at clamp(1.75rem, 1.25rem + 2vw, 2.25rem), 1.1, -0.02em.
- **Title** (700, 1.375rem, 1.2): Step titles and dataset counts.
- **Tab** (700, 1.125rem; 1rem below 1200px): The tab's name, with its figure under it in Roboto 400 0.9375rem.
- **Language name** (600, 1.0625rem, 1.2): The names listed under the card.
- **Lede** (400, 1.1875rem, 1.0625rem below 1200px, 1.45, max 30ch; 36ch stacked): The sentence under the headline, in paper.
- **Body** (400, 1rem, 1.5): Reading text. The card's area line is 1.0625rem; notes are 0.9375rem and 0.875rem.
- **Label** (700, 1rem; 1.1875rem for the Join button): Button labels. Wordmark is 800 at 1.5rem, -0.01em.

Counts use `tabular-nums` (the `.tabular` class) so figures line up.

### Named Rules
**The No Unconfirmed Script Rule.** A language's own-script name is shown only once a speaker has confirmed it, and then with its own `lang` tag (Kokborok is `trp-Beng`, never `bn`). Until then the page shows Latin names.

**The Rem Rule.** Type, columns and the card are in rem, so the page holds at twice the default text size (see Layout).

## Layout

A centered column (max 1360px), 16px side padding when stacked, 32px in the compact columns, 48px from 1200px. The masthead (wordmark and Log in) is drawn over the top of the first screen.

**Three columns from 62.5rem** (1000px at the default text size). The first screen is at least one viewport tall (and at least 720px), on deep forest. The map is drawn behind the whole of it; the words and Join sit in the left column (25rem, 19rem below 1200px), the tabs, card and names in the right one (24rem, 21rem), and the middle stays free for the map. The pause control and the note that places are not borders sit at the bottom left.

**Stacked below that.** Headline, lede, Join, the three tabs, the map (min(92vw, 28rem) tall), the card, the names, the note. Because the threshold is in rem and read in script (`useLayoutSize`), large browser text stacks the page as a narrow screen does.

**The card is as tall as the tallest of its tab** (every card of the tab is laid invisibly in the same cell), so the names below it do not move while the tour runs. The names stand in at most two columns of at least 8.5rem, filled down the first column, then the second.

**Below the first screen**, on forest: "How to take part" (heading and Join on the left, three numbered steps and the four kinds of task on the right from 1000px), then the footer rule, the note on the census figures and the credit to Shoonya.

**Responsive commitments.** No sideways scrolling and no text off screen from 360px to 1920px, at 16, 20 and 32px text (`e2e/landing.spec.js`). The auth card is full width to a 30rem maximum; the login sheet is full width below the sm breakpoint and 420px above; the join panel resets MUI's 360px dialog minimum width so it fits a 360px phone.

## Elevation & Depth

The landing page is flat: the card is set off by its paper against the forest, with no shadow and no border.

### Shadow Vocabulary
- **Auth card** (`0 16px 40px rgba(0,0,0,0.3)`): The paper card on the forest ground of the auth pages.

### Named Rules
**The Blurred Lift Rule.** Where a shadow is used it is an offset, blurred drop. A flat, hard-edged offset block shadow is never used.

**The Reduced-Motion Rule.** When the visitor prefers reduced motion, nothing moves by itself and every transition is off: the map is the still, final picture and a choice changes it at once.

## Shapes

The map is the shape of the page: the true outlines of India (Natural Earth, India's point of view) and of Tripura. No district or region border is drawn. Buttons, the card and the names have a 4px corner; auth card, join panel and the login submit have a 12px corner. The login sheet is a full-height right-hand drawer with no corner radius.

## Components

### Buttons
**Join** is the one ochre button (56px tall, ink label, 1.1875rem); hover brightens it. **Log in** and the tour control are outlined (1.5px, 44px tall, white label); hover fills forest. Focus: the two-ring indicator.

### Tabs
A `tablist` of Kokborok (24.2%), Bengali (63.4%) and Other languages (their number), on a faint paper rule. The selected tab is white with a 4px ochre line that slides out under it. One tab stop for all three; arrow keys, Home and End move between them. Choosing a tab shows its first language and the tour carries on from there.

### Language card
A paper panel (4px corner) in the tab's `tabpanel`: the name, the share of the state's people where the census has one, a sentence on where it is mostly heard, and for Kokborok the dataset counts under a hairline. A new language wipes in from the top. It is a live region, silent while the tour plays and polite when it holds.

### Language names
Under the card, for Bengali and the other languages: a list of buttons. The current one is ochre with ink text and `aria-current`. Choosing one shows it and pauses the tour. Keyboard focus moving into the panel (not a press of a mouse or finger on it) pauses the tour too, so that a name is not taken from under the keyboard. A line below says how many are waiting for their first annotators.

### Landing map
Inline SVG (`LanguageMap.jsx`), one `img` with a label; the card carries its words. It rests on India with Tripura marked, then zooms about one point to Tripura and lights one language at a time: a soft radial glow clipped to the state (the whole state for Kokborok), with the Bengali dialects already passed left dim. A pin sits on the place and a paper line runs from it to the card. Cumilla and Kuki have no single area, so nothing is lit and no line is drawn. Town names step aside while the pin sits on them. Path data comes from `node scripts/geo/build-map-paths.js <dir>`; `mapPaths.js` is generated; places and their sources are in `mapView.js`.

### The tour
One clock (`useTour`) moves the map, card, name and tab together, so they cannot drift apart: India, the zoom (2.4s after a 1.1s rest), then Kokborok (6.5s), the five dialects (1.9s each) and the fourteen languages (1.5s each). It runs only while 35% of the map is in view and the browser tab is shown. Pause, Play, then Replay at the end. With reduced motion (or no IntersectionObserver) there is no tour and no control.

### Contour field
Ten hand-authored closed rings in contour green at 1px non-scaling stroke, on the auth pages. Decorative and hidden from assistive technology.

### Auth shell and card
The forest sheet with contour rings, the wordmark ("Shoonya", 800, 1.5rem) linking back to the landing page, and a centered paper card (12px corner, 40px padding from sm, 24px below, max 30rem) as the page's main. The card's buttons are 48px minimum height, 12px corner, label font 700 1rem; its links are forest, underlined.

### Login sheet
A modal right-hand drawer (paper, ink, 420px, 32px padding from sm; full width on phones) with an h2 "Log in" (1.75rem, 600), a Close icon button, email and password fields (password reveal toggle), a forest underlined "forgot password" link, and a forest full-width submit with a 12px corner in the label font. MUI's modal supplies the focus trap, Escape and backdrop handling; the first field is auto-focused; Enter submits.

### Join panel
A dialog (paper, ink, 12px corner, 24px padding, max xs) with the title "Join a language" (700, 1.75rem). It states sign-up is by invitation. When a contact address is configured at build time, a framed block shows it as selectable text with a "Copy address" button and its status line, followed by "Open in Gmail" (new tab) and "Open in mail app"; otherwise the panel says the address is not set up yet. An outlined forest Close button sits at the end.

### Inputs / Fields
Outlined MUI fields on paper or white. Border Field Border (#667770), placeholder Field Placeholder (#5B6B65), error Field Error (#C62828) for label, message and border; the error helper text is a live region. The caret is forest. MUI text fields show MUI's own focused border (the input element itself carries no ring).

### Focus (state vocabulary)
**The Two-Ring Focus Rule.** A keyboard focus indicator is an ochre outer ring (2px outline, 2px offset) outside an ink inner ring (a 2px box-shadow), so one ring reads on any ground: ochre on forest (6.23:1 on deep forest), ink on paper (15.25:1). Defined once in `tokens.focusRing`, applied globally in `index.css` (`:focus-visible`), to MUI ButtonBase through the MUI 5 theme, and to native controls.

**Other states.** Hover recolours (outlined button and name fill to forest). The current language is `aria-current`, the selected tab `aria-selected`. Error is the Field Error colour and a live region. Selection is ochre fill with ink text (7.99:1). Reduced motion removes all transitions and animations.

### Motion
Tokens: fast 120ms, base 240ms. On the landing page motion is the map's: the zoom (ease in and out), glows fading over 0.7s and the pin gliding over 550ms; the tab line (0.4s) and the card's wipe (0.45s) use `cubic-bezier(0.16, 1, 0.3, 1)`. There is no entrance animation. All of it is gated by `prefers-reduced-motion`.

## Do's and Don'ts

### Do:
- **Do** keep the page on the forest grounds; use paper (#E9F4F2) only for working surfaces and for light text on forest.
- **Do** keep map, card, highlighted name and tab driven by the one clock.
- **Do** use ochre (#E6A532) as text only on forest or deep forest.
- **Do** apply the two-ring focus indicator to every interactive element, from the shared `tokens.focusRing`.
- **Do** add every new text-on-ground pairing to `tokens.pairs` so `tokens.test.js` asserts it (4.5:1 text, 3:1 graphics and UI components).
- **Do** size type and columns in rem and keep them intact at a 20px and 32px root.
- **Do** show only real data: counts come from `landingData`, and unannotated languages are an invitation ("waiting for its first annotators"), not a gap.
- **Do** gate every animation on `prefers-reduced-motion`.

### Don't:
- **Don't** set vermilion as text, or show it on forest without an outline.
- **Don't** draw district or region borders, or show an own-script name no speaker has confirmed.
- **Don't** set ochre text, rules or icons on paper (1.91:1).
- **Don't** place a field on a dark ground without overriding the global placeholder (#5B6B65) and border.
- **Don't** return cream or a warm off-white as a page ground.
- **Don't** add hard offset block shadows, bordered cards or decoration that says nothing to the landing page.
- **Don't** invent counts, partners or testimonials; none exist.
- **Don't** copy values from `src/ui/theme/theme.js` that are not in `tokens.js` (the legacy interior: #FD7F23 tab indicator, #D6EAF8 and #E9F7EF table stripes, #f1f1f1 app bar gradient, #F8F8FA table head, #3A3A3A tab and caption text, #0C0F0F body2 text, MUI `secondary` white, 20px pill buttons, display weight 300). They belong to the not-yet-restyled app interior, not to this system.
