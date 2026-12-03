# Dyslexia-friendly fonts

## Why

Some writers read more easily in a font made for dyslexia or low vision. Today the only choices are iA Writer Mono, Duo and Quattro. This adds three fonts made for that purpose, offered next to the existing ones.

## Goals

- Offer Atkinson Hyperlegible Next, Atkinson Hyperlegible Mono and Lexend as font choices.
- Keep it one choice: one stored font setting, picked from one list. The new fonts are labeled "For dyslexia".

## Non-goals

- Sitka and other Microsoft Fluent fonts. Their license forbids distributing them, and the folder has been removed.
- An "easier to read" switch that maps each iA font to a counterpart. Considered and dropped (see Approaches).
- Changing letter spacing, line height or size per font.

## Approaches

- **Second row (picked).** The iA fonts on one row, then "For dyslexia:" with Atkinson, Atkinson Mono and Lexend. Every font is one pick. The cost is more room, handled by keeping the top bars short (below).
- **Switch.** A toggle that swaps each iA font for a dyslexia counterpart. Tidier, but only Mono has a real match, so the pairs feel forced.

## Design

**Choices** (`src/lib/prefs.ts`): `FontChoice` grows to `'mono' | 'duo' | 'quattro' | 'atkinson' | 'atkinson-mono' | 'lexend'`. Same `ts.font` key, same default (Duo). An unknown stored value still falls back to Duo.

**Labels**: Atkinson, Atkinson Mono, Lexend.

**Where they show** (`FontSwitch`):
- Writing settings panel (the `Aa` panel): the full list. Mono, Duo, Quattro on the first row; a quiet "For dyslexia" label, then Atkinson, Atkinson Mono, Lexend on a second row. "(current)" works as it does now.
- Top bars on the start and write pages: Mono, Duo, Quattro only, so the bar stays short. If a dyslexia font is the current one, it appears as a fourth item, shown as selected, so the bar always shows what is in use. *(My call.)*

**CSS** (`src/index.css`): one `:root[data-font="..."]` block per new font setting `--font-text`. Fallbacks: `ui-sans-serif, sans-serif` for Atkinson and Lexend, `ui-monospace, monospace` for Atkinson Mono.

**Atkinson files**: move to `public/fonts/atkinson-hyperlegible-next/` and `public/fonts/atkinson-hyperlegible-mono/`, matching the iA folders. Keep only Regular, RegularItalic, Bold and BoldItalic `.woff2` (the app uses 400 and 700, upright and italic), plus the SIL Open Font License text, which the license requires shipping alongside the fonts. Delete the rest of both folders and the whole 2020 original Atkinson folder, which Next replaces. *(My call: cuts about 7 MB, and the PWA only precaches `.woff2`.)* Add `@font-face` rules to `public/fonts/fonts.css`.

**Lexend**: linked from Google Fonts, weights 400 and 700 (Lexend has no italics; the browser slants it). The stylesheet `<link>` is added to the page only when Lexend is chosen, so visitors who never pick it make no request to Google. *(My call, for privacy and speed.)* Add a Workbox runtime cache for `fonts.googleapis.com` and `fonts.gstatic.com` in `vite.config.ts` so Lexend keeps working offline after it has loaded once. *(My call.)*

## Left to the builder

- Exact spacing and styling of the "For dyslexia" label, matching the panel's quiet text.
- Tests: extend `FontSwitch.test.tsx` (new choices apply and persist, top bar shows the fourth item only when a dyslexia font is current, settings shows both rows) and a prefs test for Lexend's link being added and not duplicated.
