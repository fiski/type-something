# Focus mode, typewriter scrolling, writing settings and type-to-start

Date: 27 Nov 2026. Follows `2026-11-27-type-something-design.md` (v1).

## Intent

Writing should feel like iA Writer: the sentence you are on stands out, the line
you are typing stays put on screen, and on desktop you can start typing the
moment the app opens. These are writing aids, not features to manage, so they
are quiet, off by default, and remembered once chosen.

## Figma

File: https://www.figma.com/design/aAIFTrlWQTK0Q6xIgBGY7V/type-something (key
`aAIFTrlWQTK0Q6xIgBGY7V`).

- Settings sheet: section "Revised — after critique" (9:775), frame "06 Writing
  settings sheet" (10:1551). Build only its "Focus" and "Typewriter scrolling"
  groups; leave out the last group (Copy all text / Share… / Clear page). Its
  iOS look (inset grouped rows, green switch, blue tick) is a reference for
  layout and spacing, restyled to this app's tokens and fonts.
- Desktop start: section "App as built — 27 Nov 2026" (28:1506), frame
  "Desktop · Start" (29:1523).

## Goals

- **Focus mode.** Dims all text except the sentence the cursor is in. A
  "Paragraph" setting widens that to the paragraph. Off / Sentence / Paragraph.
- **Typewriter scrolling.** Keeps the line with the cursor at a fixed height,
  roughly the middle of the visible area; the text scrolls past it. On a phone
  the visible area is the space above the on-screen keyboard.
- Both work on phone and desktop, independently of each other.
- **Writing settings sheet**, opened by an "Aa" button, holding Font,
  Focus and Typewriter scrolling. Based on Figma "Revised — after critique",
  frame "06 Writing settings sheet" (node 10:1551), minus its page actions.
- **Desktop top bar** gets quick toggles: Focus, Typewriter, and "Aa".
- All three settings are remembered like the font (`localStorage`, same
  try/catch pattern as `src/lib/prefs.ts`).
- **Desktop start screen** matches Figma "Desktop · Start" (node 29:1523): the
  title is hidden, and the first choice is a live, focused line reading "Just
  start typing something" in the placeholder tone. Typing there starts a free
  entry with what was typed.

## Non-goals

- The rest of the revised phone design (start screen as canvas, inline prompt
  with "Another prompt / Dismiss", word/character/reading-time counter, "saved"
  flash, Copy all text, Share, Clear page with Undo). That is a separate later
  project once the owner cleans up Figma.
- Changing the phone start screen. Its frame ("Phone · Start", 30:1570) is
  unchanged apart from the hidden title.
- Rich text or any change to how text is stored.

## Anti-goals

- Anything that makes typing less reliable: lost characters, broken
  autocorrect, broken accent/IME input, broken undo, the cursor jumping.
  If focus or typewriter would cost any of that, they stay off. (Builder's
  call on what that means: a bar for shipping, not runtime detection. They
  are off by default, and must be checked by hand before release in desktop
  Chrome, desktop Safari, iOS Safari, and Android Chrome with Gboard. A
  setup that fails gets fixed or the feature doesn't ship.)
- Known, accepted cost: a keyboard's underline on the word being composed is
  invisible while focus mode is on, because the textarea's own text is
  transparent.
- Scrolling that fights the user: typewriter must not yank the page while they
  scroll to read, select with the mouse, or drag a selection.

## Approaches

1. **Styled copy behind the textarea (chosen).** Keep the `<textarea>`. Render
   the same text in a mirror element directly behind it with identical font,
   size, line height, width, padding and wrapping (`white-space: pre-wrap`,
   `overflow-wrap: break-word`). The textarea's text is transparent, its caret
   stays visible (`caret-color`). The mirror shows the active sentence or
   paragraph in `fg` and the rest dimmed. The mirror also gives the caret's
   vertical position (a marker span at the caret offset), which typewriter
   scrolling uses. Trade-off: the two layers must wrap identically; any style
   drift shows as misaligned text.
2. **Editable div (contenteditable).** Real styled spans, simpler dimming.
   Rejected: autocorrect, IME, undo and paste are unreliable on phones, and it
   is a lot of code for plain text.
3. **CSS Custom Highlight API.** Can't style text inside a textarea, so it
   needs approach 2 underneath. Rejected for the same reason.

Picked by the owner: 1.

## Decided

- Focus unit: sentence; paragraph when "Paragraph" is chosen.
- Toggles: in the desktop top bar and in the settings sheet.
- Phone: both features, with the typing line held near the middle of the space
  above the keyboard.
- Settings remembered across visits.
- Desktop start: typing right away starts writing.
- Scope A (above); revised phone design later.

## Design

> Superseded by the Amendment below where it describes the old model (two settings, Focus Off/Sentence/Paragraph plus a Typewriter switch, everything off by default). Kept as history.

**Settings** (`src/lib/prefs.ts`): `focus: 'off' | 'sentence' | 'paragraph'`
(default `'off'`), `focusUnit: 'sentence' | 'paragraph'` (last unit chosen,
default `'sentence'`), `typewriter: boolean` (default `false`). Keys `ts.focus`,
`ts.focusUnit`, `ts.typewriter`. Changes apply live to an open canvas and
across components (a small shared store, so the bar and the sheet stay in sync).

**What counts as the current sentence / paragraph** (pure functions in
`src/lib/`, unit tested):
- Paragraph: the run of text between newline characters that contains the
  cursor. A blank line is its own (empty) paragraph.
- Sentence: within the paragraph, split with `Intl.Segmenter(…, { granularity:
  'sentence' })`, falling back to splitting after `.`, `!`, `?` (plus closing
  quotes/brackets) followed by whitespace. The current sentence is the one
  containing the cursor; with the cursor right after a sentence's trailing
  space, it is the next (new) sentence.
- With a selection, the active span covers the whole selection.
- Focus never dims the prompt line, only the typed text.

**Dim colour:** a new token `--color-dim` = `#8C8C8C` (Figma note: about 3:1 on
`#F7F7F7`, quiet but readable).

**Typewriter scrolling:**
- The textarea grows with its content (no inner scrollbar); the page scrolls.
- Padding above and below the text is large enough (≈ half the visible height)
  that the first and last lines can reach the middle.
- After input, and after cursor moves by keyboard, scroll the window so the
  caret line sits at ~45% of the visible height (`visualViewport` height on
  phones). Not on mouse/touch selection, and not while the user is scrolling.
- Respects reduced motion (instant scroll).
- Where things start (builder's call, like iA Writer and Figma "03 Prompt"):
  the extra space goes above everything in the column, so the prompt sits
  directly above the first line and both start near the middle. On phones the
  prompt bar (prompt + its controls) moves down with them. Turning typewriter
  on or off visibly moves the text; that is expected.

**Phone write layout:** footer becomes "Aa" on the left, Done on the right
(the font switch moves into the sheet). "Aa" opens the sheet: a bottom sheet
over a scrim; closes with ×, a tap outside, or Escape. Sections, top to bottom:
Font (Mono / Duo / Quattro), Focus (Off / Sentence / Paragraph, with the hint
"Dims everything except what you're writing now."), Typewriter scrolling
(switch, hint "Keeps the line you're typing at the same height on screen.").
Whole rows are tap targets. Closing returns focus to the textarea with the
cursor where it was.

**Desktop top bar:** left side: fonts, then "Focus" and "Typewriter" toggles
(pressed state like the font buttons), then "Aa". "Focus" switches between off
and the last chosen unit. "Aa" opens the same settings content, as a panel
anchored under the bar. Bar fade behaviour unchanged.

**Desktop start screen** (wide layout only): hidden title kept for screen
readers. First line is a focused textarea, one line tall, placeholder "Just
start typing something", text size and placement as the old first choice. The
first input navigates to `/write/<new id>?mode=free` carrying the typed text in
router state; the editor starts with that text, the cursor at its end, and
treats it as unsaved changes. "Give me something to type about", Continue and
History stay as they are. On phones the start screen is unchanged (buttons).

## Left to the builder

- Exact mirror implementation and how alignment is verified (a test that
  styles match; a manual check in Chrome and Safari/WebKit).
- Scroll-intent detection details for typewriter.
- Sheet and panel markup (native `<dialog>` is fine) and transitions.
- Test strategy for layout-dependent behaviour (jsdom has no layout; unit-test
  the pure parts, run the app to check the rest).

## Amendment — 27 Nov 2026 (owner's correction)

Replaces the two separate settings above (Focus Off/Sentence/Paragraph plus a
Typewriter scrolling switch). The owner's model:

- **Focus mode = the line you're typing is centred on screen.** It has three
  kinds; all three centre the line:
  - **Typewriter**: centred, all text stays the normal dark colour.
  - **Sentence**: centred, only the sentence being written is dark.
  - **Paragraph**: centred, the paragraph being written stays dark; pressing
    Enter (starting a new paragraph) dims everything before it.
- **Off**: normal writing as before, nothing centred or dimmed.
- **One setting**: `focus: 'off' | 'typewriter' | 'sentence' | 'paragraph'`.
  **Default `'typewriter'`** (centred by default). The last chosen non-off kind
  is remembered (`lastFocus`, default `'typewriter'`) for the desktop toggle.
  Storage keys `ts.focus`, `ts.lastFocus`; `ts.focusUnit` and `ts.typewriter`
  are dropped (never shipped).
- **Sentence end (owner chose "B")**: a finished sentence stays dark until the
  first character of the next sentence is typed; only then does it dim. (A
  new empty paragraph after Enter has nothing dark, like Paragraph.)
- **Settings sheet**: Font, then one Focus group with Off / Typewriter /
  Sentence / Paragraph and the hint "Keeps the line you're typing in the
  middle of the screen. Sentence and Paragraph also dim the rest." The
  Typewriter scrolling switch is removed.
- **Desktop bar**: one `Focus` toggle (off ↔ last kind) and `Aa`; the
  `Typewriter` toggle is removed.
- This deliberately differs from the Figma sheet (node 10:1551), which has a
  separate switch; the owner's written description wins.
