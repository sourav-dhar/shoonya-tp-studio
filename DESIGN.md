---
name: Shoonya TP Studio, Language Atlas
description: One forest-green survey map of Tripura's languages, Bengali and its dialects among them, where each is a territory that fills in as people annotate it.
colors:
  forest-sheet: "#0F4C3A"
  forest-deep: "#0A3629"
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
    fontSize: "clamp(3rem, calc(3.85vw + 1rem), 4.5rem)"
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
  numeral:
    fontFamily: "\"Bricolage Grotesque Variable\", \"Anek Bangla Variable\", \"Noto Sans Chakma\", sans-serif"
    fontSize: "5rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.04em"
  plate-native:
    fontFamily: "\"Bricolage Grotesque Variable\", \"Anek Bangla Variable\", \"Noto Sans Chakma\", sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.15
  lede:
    fontFamily: "\"Roboto\", \"Anek Bangla Variable\", \"Noto Sans Chakma\", sans-serif"
    fontSize: "1.375rem"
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
  swatch: "3px"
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
  key-button:
    backgroundColor: "{colors.forest-deep}"
    textColor: "{colors.white}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  key-button-hover:
    backgroundColor: "{colors.forest-sheet}"
    textColor: "{colors.white}"
  key-button-large:
    backgroundColor: "{colors.forest-deep}"
    textColor: "{colors.white}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0 24px"
    height: "60px"
  detail-panel:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "12px"
  detail-slot-empty:
    backgroundColor: "{colors.forest-deep}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    padding: "12px"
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

**Creative North Star: "The Survey Sheet"**

The first page is one survey map of Tripura's languages (the visible copy says "map"; "sheet" below is this document's name for the ground). A deep forest-green ground carries lighter-green contour rings, ochre grid-reference ticks, fourteen plots, one per language, and five more for the dialects of Bengali as Tripura speaks it, each drawn as an irregular land parcel with its name lettered below it in its own script. A language with real data is a vermilion territory; a language still waiting for its first annotators is pale water. Pressing a plot lifts the sheet and fills the territory. The sheet does not end at the fold: onboarding and the platform description continue on the same forest ground, with the contours running on at lower contrast.

The system is a map's, not an app's. Colour is spent on meaning (data, openness, the call to action), type is large and confident, and depth is a lifted sheet, never a card stack. Working surfaces (the login sheet, the auth cards, dialogs, the language detail) are the one place the ground changes: they are paper, a cool pale-water light, and carry ink text. The authenticated app interior is not yet restyled and inherits this world through restraint; its legacy theme values are outside this system (see Do's and Don'ts).

**Key Characteristics:**
- One forest-green sheet from masthead to footer; the page is never cream.
- Meaning-bearing colour: vermilion means data, water tint means open, ochre means "for you" and the way in.
- Each language lettered in its own script, larger than Latin names, with a correct `lang` tag.
- Depth by blurred lift shadows only; no hard offset shadows, no card borders on the sheet.
- Two-ring keyboard focus that reads on both forest and paper.
- Real data only: counts come from the Kokborok figures in the data file, never typed into copy.

## Colors

A cool, saturated green-and-water palette with two warm signals. Hex values are the normative source in `src/ui/theme/tokens.js`; `src/index.css` mirrors them as `--color-*` custom properties and `tokens.test.js` fails if they drift.

### Primary
- **Forest Sheet** (#0F4C3A): The page ground, the MUI primary, the login submit fill, the hover fill of a key button, and the text and outline colour of secondary buttons on paper (Close).
- **Deep Forest** (#0A3629): Key-button fill, the empty detail slot, MUI primary dark and the avatar, the page scrollbar track. The darkest ground; text on it clears 11:1.

### Secondary
- **Contour Green** (#2FA37A): Contour rings, the empty-territory outline, the footer rule, the dashed empty-slot border, the page scrollbar thumb, the micro-ticks of the grid margins. Graphic only.
- **Ochre** (#E6A532): The "for you" signal. The headline's last phrase, step numerals and rules, the primary Join key frame, status lines on empty plots, the grid ticks and letters, the outer focus ring, text selection fill.

### Tertiary
- **Vermilion** (#E4572E): A territory that has data, and the swatch on the Log in key. Graphic only.
- **Water Tint** (#BFE3E0): An empty territory ("waiting for its first annotators") and its legend chip.

### Neutral
- **Paper** (#E9F4F2): Working surfaces (detail panel, login sheet, auth cards, join panel) and light text on forest (lede, notes, legend, footer link). Derived from the water tint, not a warm cream.
- **Ink** (#0B1F1A): Text on paper, on ochre and on water tint; the inner focus ring; the selection text.
- **White** (#FFFFFF): Headlines and key-button labels on forest; plot names; MUI primary contrast text.
- **Field Border** (#667770): Input outline on paper and white (4.21:1, a 3:1 UI component).
- **Field Placeholder** (#5B6B65): Placeholder text, the single global value (5.00:1 on paper, 5.62:1 on white).
- **Field Error** (#C62828): Error label, message and border on paper (5.00:1); MUI error main.

### Contrast, computed from the tokens
White on forest 9.93, on deep forest 13.35. Paper on forest 8.83, on deep 11.88. Ochre on forest 4.63, on deep 6.23. Ink on paper 15.25, on water 12.47, on ochre 7.99. Forest on paper 8.83, on water 7.22. Contour on deep 4.22, on forest 3.14. Vermilion on paper 3.28, on deep 3.63, on forest 2.70. Every pairing the pages use is declared in `tokens.pairs` and asserted by `tokens.test.js`.

### Named Rules
**The Graphic-Only Vermilion Rule.** Vermilion is a fill or a swatch, never a text colour, and never alone on forest (2.70:1). A vermilion territory is always bounded by an ochre outline (3:1+), and pressed by a paper outline.

**The Ochre-On-Forest Rule.** Ochre is text only on forest or deep forest (4.63 and 6.23). On paper it is 1.91:1, so it is never text, rule or icon there.

**The Cool Paper Rule.** Paper is a pale-water light (#E9F4F2). Cream is retired as a page ground. The page itself is the forest sheet; paper is for working surfaces and for light text on forest.

**The Fixed Placeholder Rule.** The theme sets one global placeholder colour (#5B6B65), valid on paper and white. It is 1.77:1 on forest and 2.38:1 on deep forest. Every shipped field sits on paper; a field placed on a dark ground must override the placeholder (and the field border) for that ground.

**The Colour Means Something Rule.** Vermilion = has data, water = open, ochre = invited, contour green = the land itself. Do not recolour a plot for decoration. (The dialect map's glows are keys to places; see Components.)

## Typography

**Display Font:** Bricolage Grotesque Variable (with Anek Bangla Variable, Noto Sans Chakma, sans-serif)
**Body Font:** Roboto (with Anek Bangla Variable, Noto Sans Chakma, sans-serif)
**Label Font:** same stack as display

**Character:** A heavy, slightly quirky grotesque for everything that is lettering on the sheet, paired with plain Roboto for reading. The Bengali and Chakma faces are in every stack so scripts render correctly and never fall to a system face. All faces are self-hosted from `@fontsource` packages (no Google Fonts requests, and the landing and sign-in pages make no request to any AI4Bharat host; see the privacy notes in `FORK_NOTES.md`). Roboto is loaded at 300, 400, 500 and 700.

### Hierarchy
- **Display** (800, clamp(2.75rem, 1rem + 5vw, 5.5rem) stacked; from 1024px clamp(3rem, calc(3.85vw + 1rem), 4.5rem), 0.98, -0.035em): The landing headline only, max 8em wide. 55px at 1024px, 72px (the cap) from 1440px.
- **Headline** (700, 1.75rem, 1.1, -0.01em; 2.25rem from md for onboarding and platform sections): Section titles. Login sheet and join panel titles use 1.75rem. Auth card titles are 800 at clamp(1.75rem, 1.25rem + 2vw, 2.25rem), 1.1, -0.02em.
- **Title** (700, 1.375rem, 1.2): Onboarding step titles. Language detail heading is 700 at 1.5rem.
- **Numeral** (800, 3.5rem, 5rem from md, 1, -0.04em): The onboarding step numbers, in ochre.
- **Plate lettering** (700 at 1.5rem for a native-script name, line height 1.15; 700 at 1.125rem for a language with no native name; the Latin name under a native name is 0.875rem; the status line is 0.8125rem, weight 400 for data and 600 for "Be the first"): Names sit below each plot, white, with `lang` set to the language's own tag (for example trp-Beng, ccp-Cakm).
- **Lede** (400, 1.25rem from md and 1.125rem below, 1.45, max 36ch): The sentence under the headline, in paper.
- **Body** (400, 1rem, 1.5; 1.0625rem and max 46ch in the platform section, 32ch for step text): Reading text. Notes and the footer link are 0.9375rem; the legend is 0.8125rem.
- **Label** (700, 1rem; 1.1875rem for the large key): Key-button labels. Wordmark is 800 at 1.5rem, -0.01em.

Counts use `tabular-nums` (the `.tabular` class) so figures line up.

### Named Rules
**The Own Script Rule.** A language's native name is lettered larger than Latin text and carries its own `lang` tag. Kokborok is `trp-Beng` (Bengali script), never `bn`.

**The Rem Rule.** Type, plot columns and the detail slot are in rem and measured, so text up to a 32px root stays inside its cell (see Layout).

## Layout

The page is a single sheet. A centered column (max 1360px) with 16px side padding below md and 48px from md. The masthead is drawn over the top of the sheet; the content clears it by 108px (xs) or 92px (md).

**Side by side from 1024px.** A 12-column grid (24px column gap, 40px row gap). Columns 1 to 7 hold the headline (2vh top offset), the lede and Join (sharing a row where there is room), then the Bengali plate under a 2px ochre rule. Columns 8 to 12 hold the languages plate (heading, legend, detail slot, plot field). The two plates are peers: the same heading size, plots and detail slot, and both start in the first viewport. Below 1024px everything stacks: headline, lede, Join, Bengali, then the languages. The 1024px threshold is chosen so the language field has 3 columns and Kokborok, the first plot, is inside the first viewport at 1024x768 (4 columns from about 1350px).

**The Bengali plate** places its detail slot beside the heading from 1280px and under it below that. Its five plots stand in one row where the plate is at least 632px wide (viewports 672 to 1023px, and from 1220px), otherwise three and two, or two, two and one on phones.

**The plot field** is `repeat(auto-fill, minmax(6.5rem, 1fr))`, 8px column gap and 20px row gap. Because the track minimum is in rem, columns widen with larger text and labels keep room.

**The detail slot** is one always-rendered cell, sticky at 8px from the top, that holds every language's detail laid out invisibly in the same grid cell so the slot is as tall as the tallest detail at any text size. Opening, switching or closing a detail never moves content below it. A focused plot scrolls clear of the slot (its measured height is published as a CSS variable, plus 24px).

**Ticked margins** run the full sheet height on both edges (10px wide on xs, 20px from md): an ochre tick every 72px and a contour-green tick every 12px at 0.7 opacity, mirrored on the right. From md, grid letters A to G run across the top in ochre, 0.6875rem, 600, 0.2em tracking, at 0.8 opacity. All of it is decorative (hidden from assistive technology, pointer-transparent).

**Below the fold** the onboarding section (three columns from md, 64px gap, each under a 2px ochre rule) and the platform section (two columns from md, 64px gap, ochre rule) continue on the sheet. Vertical rhythm uses the 8px unit: sections pad 48 to 80px, headline to content 32 or 48px.

**Responsive commitments.** The page must not scroll sideways at 360px (the e2e suite checks it). The auth card is full width to a 30rem maximum; the login sheet is full width below the sm breakpoint and 420px above; the join panel resets MUI's 360px dialog minimum width so it fits a 360px phone. Text-size resilience is asserted in `e2e/landing.spec.js` at a 20px root (detail text inside its panel) and a 32px root (every plot label inside its cell, long names wrapping with `overflow-wrap: anywhere`).

**Parked.** The plots currently sit in an even grid. They are not yet composed by grid reference (placed to correspond to the ticked A to G margins); that is a recorded phase 3 polish item, not a current rule.

## Elevation & Depth

Flat on the sheet, lifted on interaction. There are no borders on cards and no hard offset shadows; every shadow is a blurred drop. Depth reads as a sheet of paper rising off the map.

### Shadow Vocabulary
- **Plot at rest** (`filter: drop-shadow(0 1px 2px rgba(0,0,0,0.3))`): A small contact shadow under each territory.
- **Plot hover or focus** (`translateY(-3px)` with `drop-shadow(0 6px 5px rgba(0,0,0,0.35))`): The sheet rises slightly.
- **Plot pressed (lifted)** (`translateY(-6px) scale(1.08)` with `drop-shadow(0 14px 10px rgba(0,0,0,0.55))`): The pressed territory lifts and its shadow gains offset and blur.
- **Key button** (`box-shadow: 0 8px 20px rgba(0,0,0,0.25)`): The map-key buttons sit above the sheet.
- **Detail slot, stacked layout only** (`0 8px 20px rgba(0,0,0,0.3)`; none from 1024px): Shown only where the pinned slot floats over plots scrolling beneath it.
- **Auth card** (`0 16px 40px rgba(0,0,0,0.3)`): The paper card on the forest sheet.

### Named Rules
**The Blurred Lift Rule.** Shadows are offset and blurred drops that suggest height. A flat, hard-edged offset block shadow is never used.

**The Reduced-Motion Rule.** When the visitor prefers reduced motion, every entrance, transition and fill animation is off and a state change is instant: the lifted shadow and transform still apply, with no transition.

## Shapes

Land parcels and map keys. Plots are 14 hand-authored irregular polygons on a 100 by 100 sheet (straight survey edges, a few curved coastline stretches, notches, inlets and detached islets), cycled by index. They make no geographic claim. Each has a dashed inner outline scaled to 62% as a survey mark. Buttons and panels are quiet by comparison: key buttons and the detail panel have a 4px corner; auth card, join panel and the login submit have a 12px corner; swatches and legend chips have a 3px corner with a 1.5px outline. Stroke weights: territory outline 2.5 (3.5 when pressed), inner survey line 1.5, contour rings 1 (non-scaling). The login sheet is a full-height right-hand drawer with no corner radius.

## Components

### Map-key button (KeyButton)
A swatch and a label inside a frame, the same form as the legend entries. The swatch is decorative (hidden from assistive technology), so the accessible name is the label.
- **Shape:** 4px corner; 44px tall (60px for the large Join key); 16px side padding (24px large); 1.5px frame (2px large).
- **Colour:** deep forest fill, white label, frame paper (ochre for the primary Join a language key). Swatch 16px (20px large) with a 1.5px outline: vermilion with ochre on Log in, water tint with contour green on Join.
- **Type:** label font, 700, 1rem (1.1875rem large). Large key carries an arrow end icon.
- **Hover:** fill goes to forest, frame to white. Focus: the two-ring indicator.
- **Shadow:** 0 8px 20px at 0.25.

### Language plot
A button (`aria-pressed`) holding the territory drawing and its lettering. At rest the territory lies flat with a contact shadow; hover and keyboard focus raise it 3px; pressing lifts it 6px, grows it 8% and fills the territory from its bottom edge (a 240ms scaleY fill-in).
- **Data (vermilion fill, ochre outline, paper survey line at 0.7):** Kokborok. Status line is paper, tabular, and reads the summed total ("6,724 items").
- **Open (water tint fill, contour outline, dashed contour survey line):** Status line "Be the first" in ochre.
- **Pressed while open (ochre fill, paper outline, ink survey line):** "open for you".
- **Name:** white, own script large, Latin name beneath. Accessible name is spelled out ("Kokborok, 6,724 items" or "Mog, open for the first annotators"); the lettering is hidden from assistive tech to avoid double reading.
- **Behaviour:** Escape on a focused plot closes the detail; pressing the selected plot again closes it.

### Detail slot and panel
A paper panel (4px corner, 12px padding, ink text) with the language name in its own script (700, 1.5rem) beside the Latin name (400, 1rem), an outlined Close button in forest, then either the dataset list with counts in bold tabular figures and a total, or "Waiting for its first annotators. Nothing is annotated in this language yet, so you could be the first." Focus moves into the panel only after the visitor has pressed a plot; Escape or Close returns focus to that plot. With nothing selected the slot shows a deep-forest cell with a dashed contour border: "Press a language to see its data."

### Contour field
Ten hand-authored closed rings (two summits and two wrapping rings) in contour green at 1px non-scaling stroke: the inner rings 0.7 opacity, the two outer 0.4. Decorative and hidden from assistive technology. Below the fold it repeats mirrored at 0.5 opacity so the sheet carries on. The auth pages reuse it.

### Grid margins
Ticked ochre and contour edges with A to G lettering, described in Layout. They are the recognisable-with-content-removed signature, together with the contours and plot shapes.

### Dialect map
The band directly below the first screen, on the forest sheet with the contours running under it: from 900px the map on the left (7 of 12) and, on the right, an ochre rule, the heading, the list and the note on the other languages; below that heading, map, list. The map is inline SVG in a deep-forest stage (5:6, 4px corner, no border), no taller than 82vh. It draws India (Natural Earth, India's point of view), then zooms about one point to Tripura, then lights the Bengali dialects one at a time: a soft radial glow clipped to the state, a paper leader and a label; the list row beside it takes a deep-forest ground. There is no district data, so no district or region border is ever drawn: places are approximate, from the district towns (`mapView.js`), and a dialect whose area is not known (Cumilla) is listed and left off. Kokborok and the other languages are named as spoken across the state and get no area.
- **Colour on this map names a place, not a data state:** Sylheti water tint, Khas Bangla ochre, Noakhali contour green, Chittagonian paper with a dashed ring (an influence). Vermilion is not used.
- **Lettering on the map** is capped by the map's own width (`cqw`); the list carries the same words and grows with the text size.
- **Motion:** 7.7s, once, when 35% of the map is in view; it asks for no frames while out of view. Pause/Play and Replay below the map. With reduced motion (or no IntersectionObserver) the last picture is shown, still, without controls.
- **Path data** comes from `node scripts/geo/build-map-paths.js <dir>`; `mapPaths.js` is generated.

### Onboarding steps
An ordered list of three steps (Get invited, Pick a language, Do your first task). Each sits under a 2px ochre rule with a large ochre numeral, a white title and paper text; from md a wordless ochre arrow (48 by 16, 2px stroke, round caps) points to the next step. Decorative arrows and numerals are hidden from assistive technology.

### Platform section
Two columns under ochre rules: the four task types (bold white lead, paper text) and the real Kokborok dataset counts in white tabular figures, then "Every other language, and every Bengali dialect, is waiting for its first annotators."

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

**Other states.** Hover raises or recolours (key button fill to forest, plot lift). Pressed is `aria-pressed` plus the lifted territory. Error is the Field Error colour and a live region. Selection is ochre fill with ink text (7.99:1). Reduced motion removes all transitions and animations.

### Motion
Tokens: fast 120ms (defined, unused on the landing page), base 240ms. The entrance rises each part of the sheet 16px with a fade over 640ms on `cubic-bezier(0.2, 0.7, 0.2, 1)`, staggered 90ms per step; the contour field fades in over 900ms. Plot lift and fill use `cubic-bezier(0.16, 1, 0.3, 1)` over 240ms. Motion is gated by `prefers-reduced-motion`. The dialect map is the one longer sequence (see its section): it has its own pause and replay.

## Do's and Don'ts

### Do:
- **Do** keep the page on the forest sheet (#0F4C3A); use paper (#E9F4F2) only for working surfaces and for light text on forest.
- **Do** use vermilion (#E4572E) only as a territory fill or swatch, always with an ochre outline on forest.
- **Do** use ochre (#E6A532) as text only on forest or deep forest.
- **Do** apply the two-ring focus indicator to every interactive element, from the shared `tokens.focusRing`.
- **Do** add every new text-on-ground pairing to `tokens.pairs` so `tokens.test.js` asserts it (4.5:1 text, 3:1 graphics and UI components).
- **Do** letter each language in its own script, larger than Latin, with the right `lang` tag.
- **Do** size type, columns and slots in rem and keep them intact at a 20px and 32px root.
- **Do** show only real data: counts come from `landingData`, and unannotated languages are an invitation ("Be the first"), not a gap.
- **Do** keep every shadow a blurred drop, and gate every animation on `prefers-reduced-motion`.

### Don't:
- **Don't** set vermilion as text, or show it on forest without an outline.
- **Don't** set ochre text, rules or icons on paper (1.91:1).
- **Don't** place a field on a dark ground without overriding the global placeholder (#5B6B65) and border.
- **Don't** return cream or a warm off-white as a page ground.
- **Don't** add hard offset block shadows or cards with borders on the sheet.
- **Don't** invent counts, partners or testimonials; none exist.
- **Don't** copy values from `src/ui/theme/theme.js` that are not in `tokens.js` (the legacy interior: #FD7F23 tab indicator, #D6EAF8 and #E9F7EF table stripes, #f1f1f1 app bar gradient, #F8F8FA table head, #3A3A3A tab and caption text, #0C0F0F body2 text, MUI `secondary` white, 20px pill buttons, display weight 300). They belong to the not-yet-restyled app interior, not to this system.
