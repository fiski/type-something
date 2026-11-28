# Focus Mode, Typewriter Scrolling and Type-to-Start Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add focus mode (sentence / paragraph), typewriter scrolling and a writing-settings sheet to the canvas on phone and desktop, and let desktop users start typing directly on the start screen.

**Architecture:** The `<textarea>` stays. When focus or typewriter is on, a mirror element with identical text metrics sits in flow underneath it and the textarea is laid absolutely over it; the mirror dims inactive text and holds a caret marker used to scroll the caret line to ~45% of the visible height. Settings live in `localStorage` behind a tiny subscribable store so the desktop bar, the sheet and the canvas stay in sync.

**Tech Stack:** React 19, TypeScript, Tailwind v4, react-router 8, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-11-27-focus-typewriter-design.md`

## Global Constraints

> Superseded by the spec's Amendment (27 Nov 2026) where these describe the old model (separate `focusUnit` and `typewriter` settings, everything off by default): there is one `focus` setting, default `typewriter`, with `lastFocus`. Kept as history.

- Everything new is off by default: `focus: 'off'`, `focusUnit: 'sentence'`, `typewriter: false`.
- Storage keys: `ts.focus`, `ts.focusUnit`, `ts.typewriter`; every read/write wrapped in try/catch like `src/lib/prefs.ts`.
- Dim colour token: `--color-dim: #8C8C8C` in `src/index.css` `@theme`.
- Typewriter target: caret line centre at **45%** of the visible height (`visualViewport` when present).
- With focus and typewriter both off, the canvas renders exactly as today (plain textarea, no mirror).
- Focus never dims the prompt, only the typed text.
- Copy (exact): sheet title `Writing settings`; groups `Font`, `Focus`; options `Off`, `Sentence`, `Paragraph`; hint `Dims everything except what you're writing now.`; switch `Typewriter scrolling`; hint `Keeps the line you're typing at the same height on screen.`; desktop toggles `Focus`, `Typewriter`; settings button visible text `Aa`, accessible name `Writing settings`; desktop start placeholder `Just start typing something`.
- Figma file key `aAIFTrlWQTK0Q6xIgBGY7V`: sheet = node `10:1551`, desktop start = node `29:1523`. Load the `figma:figma-design-to-code` skill before calling `get_design_context`. Figma's iOS styling is a layout reference; use the app's tokens and `--font-text`.
- Phone start screen keeps its buttons; the `type something` heading becomes `sr-only` on both layouts.

## Review Focus

1. **Text typed while focus is on must match what's saved and shown** — the mirror must never diverge from the textarea value (e.g. trailing newline: a text ending in `\n` must still give the mirror a final empty line, otherwise the caret line is short by one). Test in Task 4.
2. **Toggling settings mid-entry must not lose text, focus or cursor position.** Test in Task 6.
3. **Sentence detection without `Intl.Segmenter`** (older Firefox/Safari) gives the same ranges for ordinary text. Test in Task 2.
4. **Blocked storage**: settings still toggle for the page's lifetime and nothing throws. Test in Task 1.
5. **Desktop type-to-start with a composed character / paste**: the whole first input value (not just one key) carries into the entry and is saved. Test in Task 7.

---

### Task 1: Writing settings store

**Files:**
- Modify: `src/lib/prefs.ts`
- Test: `src/lib/prefs.test.ts`

**Interfaces:**
- Produces:
  - `type FocusSetting = 'off' | 'sentence' | 'paragraph'`
  - `type FocusUnit = 'sentence' | 'paragraph'`
  - `type WritingPrefs = { focus: FocusSetting; focusUnit: FocusUnit; typewriter: boolean }`
  - `getWritingPrefs(): WritingPrefs`
  - `setWritingPrefs(patch: Partial<WritingPrefs>): void` — persists, updates the in-memory copy, notifies subscribers. Setting `focus` to `'sentence' | 'paragraph'` also sets `focusUnit` to it.
  - `useWritingPrefs(): [WritingPrefs, (patch: Partial<WritingPrefs>) => void]` (hook via `useSyncExternalStore`; may live in `src/lib/useWritingPrefs.ts` if you prefer hooks out of `prefs.ts`)

- [x] **Step 1: Write failing tests** in `src/lib/prefs.test.ts`:
  - `writing prefs default to all off`: `getWritingPrefs()` → `{ focus: 'off', focusUnit: 'sentence', typewriter: false }`.
  - `writing prefs are remembered`: `setWritingPrefs({ focus: 'paragraph', typewriter: true })`, then read raw: `localStorage.getItem('ts.focus') === 'paragraph'`, `ts.focusUnit === 'paragraph'`, `ts.typewriter === 'true'`; `getWritingPrefs()` matches.
  - `turning focus off keeps the unit`: set `paragraph`, then `{ focus: 'off' }` → `focusUnit` still `'paragraph'`.
  - `unknown stored values fall back`: `ts.focus = 'loud'`, `ts.typewriter = 'yes'` → defaults.
  - `blocked storage still toggles for this page`: spy `getItem`/`setItem` to throw; `setWritingPrefs({ typewriter: true })` doesn't throw and `getWritingPrefs().typewriter === true`.
  - `subscribers hear changes`: `renderHook(useWritingPrefs)`, call its setter with `{ focus: 'sentence' }` inside `act`, `result.current[0].focus === 'sentence'`.
  - Reset the in-memory copy between tests (export a test-only `resetWritingPrefsForTests()` or re-read storage in `afterEach` after `localStorage.clear()`).

- [x] **Step 2:** `npx vitest run src/lib/prefs.test.ts` → new tests FAIL (not exported).
- [x] **Step 3: Implement** in `src/lib/prefs.ts`. Read storage lazily once into a module variable; the in-memory value wins after a failed write.
- [x] **Step 4:** `npx vitest run src/lib/prefs.test.ts` → PASS.
- [x] **Step 5: Commit** `feat: remember focus and typewriter settings`

---

### Task 2: Active span for focus mode

**Files:**
- Create: `src/lib/focusSpan.ts`
- Test: `src/lib/focusSpan.test.ts`

**Interfaces:**
- Produces: `focusSpan(text: string, selStart: number, selEnd: number, unit: FocusUnit): { start: number; end: number }` — the range shown bright; everything else is dimmed.

Rules (from the spec):
- Paragraph = text between `\n` characters containing the position. `start` = index after the previous `\n` (or 0); `end` = index of the next `\n` (or `text.length`).
- Sentence = segment of that paragraph from `Intl.Segmenter(undefined, { granularity: 'sentence' })` containing the position (segments include trailing whitespace). Position at the paragraph's end belongs to the last segment, **unless** that segment ends in whitespace → empty range `{ start: pos, end: pos }` (a new sentence is starting).
- Fallback when `Intl.Segmenter` is undefined: split after `.`, `!`, `?` (optionally followed by `"`, `'`, `”`, `’`, `)`, `]`) plus following whitespace — regex `/[^.!?]*(?:[.!?]+["'”’)\]]*\s*|$)/g`, dropping empty trailing matches.
- Selection (`selStart !== selEnd`): `start` from the span containing `selStart`, `end` from the span containing `selEnd`.

- [x] **Step 1: Write failing tests** (`describe.each` over "with Segmenter" and "without Segmenter" — the second does `vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined })`):
  - `focusSpan('One. Two. Three.', 7, 7, 'sentence')` → `{ start: 5, end: 10 }`
  - `focusSpan('One. Two. Three.', 16, 16, 'sentence')` → `{ start: 10, end: 16 }`
  - `focusSpan('One. ', 5, 5, 'sentence')` → `{ start: 5, end: 5 }`
  - `focusSpan('', 0, 0, 'sentence')` → `{ start: 0, end: 0 }`
  - `focusSpan('a. b.\nc. d.', 8, 8, 'sentence')` → `{ start: 6, end: 9 }`
  - `focusSpan('a. b.\nc. d.', 8, 8, 'paragraph')` → `{ start: 6, end: 11 }`
  - `focusSpan('a. b.\nc. d.', 5, 5, 'paragraph')` → `{ start: 0, end: 5 }`
  - `focusSpan('a. b.\n\nc.', 6, 6, 'paragraph')` → `{ start: 6, end: 6 }` (blank line)
  - `focusSpan('a. b.\nc. d.', 1, 8, 'sentence')` → `{ start: 0, end: 9 }`
  - `focusSpan('He said "Hi." Then left.', 16, 16, 'sentence')` → `{ start: 14, end: 24 }`
- [x] **Step 2:** `npx vitest run src/lib/focusSpan.test.ts` → FAIL.
- [x] **Step 3: Implement** `focusSpan`.
- [x] **Step 4:** run again → PASS (both describe blocks).
- [x] **Step 5: Commit** `feat: find the sentence or paragraph being written`

---

### Task 3: Settings controls (sheet content, sheet, desktop toggles)

**Files:**
- Create: `src/components/WritingSettings.tsx`
- Test: `src/components/WritingSettings.test.tsx`
- Modify: `src/index.css` (add `--color-dim`)

**Interfaces:**
- Consumes: `useWritingPrefs` (Task 1), `FontSwitch` (existing).
- Produces:
  - `WritingSettings()` — the settings content: `Font` group (renders `<FontSwitch />`), `Focus` group as a radio group (`role="radiogroup"` named `Focus`, options `Off`/`Sentence`/`Paragraph` as `role="radio"` with `aria-checked`) + hint, `Typewriter scrolling` as `role="switch"` with `aria-checked` + hint. Whole rows are the click targets.
  - `SettingsSheet({ onClose }: { onClose: () => void })` — `role="dialog"`, `aria-modal`, `aria-label="Writing settings"`; phone: bottom sheet over a scrim; title `Writing settings` and a close button named `close`; closes on scrim click, close button and Escape (same pattern as `BrowsePrompts.tsx`).
  - `SettingsPanel({ onClose })` — same content and dialog semantics, positioned as a panel under the desktop top bar (no scrim dimming; click outside and Escape close it).
  - `WritingToggles()` — desktop bar buttons `Focus` and `Typewriter` with `aria-pressed`. `Focus` sets `focus` to `'off'` or to the current `focusUnit`.
- Styling: read Figma node `10:1551` for spacing, row height (44px rows), group spacing (16px), hint size; restyle to app tokens.

- [x] **Step 1: Write failing tests:**
  - `focus options reflect and change the setting`: render `<WritingSettings />`; `Off` radio is checked; click `Paragraph` → `getWritingPrefs().focus === 'paragraph'` and `Paragraph` `aria-checked="true"`.
  - `typewriter switch toggles`: click switch named `Typewriter scrolling` → `aria-checked="true"`, `getWritingPrefs().typewriter === true`.
  - `font choices are in the settings`: `Duo` button is present.
  - `the sheet closes on Escape, close and the scrim`: render `<SettingsSheet onClose={fn} />` three times / three cases, `fn` called once each.
  - `Focus toggle uses the last unit`: `setWritingPrefs({ focus: 'paragraph' })`, `setWritingPrefs({ focus: 'off' })`, render `<WritingToggles />`, click `Focus` → `getWritingPrefs().focus === 'paragraph'`, `Focus` `aria-pressed="true"`; click again → `'off'`.
  - `toggles and settings stay in sync`: render both `<WritingToggles />` and `<WritingSettings />`; click `Typewriter` toggle → the switch shows `aria-checked="true"`.
- [x] **Step 2:** `npx vitest run src/components/WritingSettings.test.tsx` → FAIL.
- [x] **Step 3: Implement** the four components and the `--color-dim` token.
- [x] **Step 4:** run again → PASS.
- [x] **Step 5: Commit** `feat: writing settings sheet and desktop toggles`

---

### Task 4: Writing surface with mirror (focus mode)

**Files:**
- Create: `src/components/WritingSurface.tsx`
- Test: `src/components/WritingSurface.test.tsx`

**Interfaces:**
- Consumes: `focusSpan` (Task 2), `WritingPrefs` (Task 1).
- Produces:
  - `WritingSurface(props: { value: string; onChange: (text: string) => void; onBlur: () => void; onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void; prefs: WritingPrefs; textareaRef: React.RefObject<HTMLTextAreaElement | null>; caretRef: React.RefObject<HTMLSpanElement | null>; onCaretMove?: () => void })`
  - Mirror carries `data-testid="mirror"` and `aria-hidden="true"`; the bright span carries `data-active`; the caret marker is a zero-width `<span data-caret>` at `selectionEnd`.

Behaviour:
- Both settings off → render the textarea exactly as `WritePage.tsx:254-270` does today (same classes), no mirror.
- Otherwise: a `relative` wrapper; mirror in flow (`whitespace-pre-wrap break-words`, same font size/line-height/padding classes as the textarea, plus a trailing zero-width space so a final `\n` still makes a line); textarea `absolute inset-0 h-full w-full overflow-hidden resize-none` over it.
- Focus on → textarea `text-transparent` with `caret-fg` (`caret-color: var(--color-fg)`), mirror visible: `text-dim` outside the span, `text-fg` inside. Focus off but typewriter on → textarea text visible, mirror `invisible` (measure only).
- Selection tracked from the textarea's `onSelect`, `onKeyUp`, `onInput`; `onCaretMove` fires after keyboard input/navigation only (not pointer selection) — Task 5 uses it.
- Share all metric classes between the two layers through one constant so they cannot drift.

- [x] **Step 1: Write failing tests:**
  - `with everything off there is no mirror`: render with defaults → `queryByTestId('mirror')` is null; textbox does not have class `text-transparent`.
  - `focus on: the current sentence is bright`: `prefs.focus = 'sentence'`, value `'One. Two. Three.'`, set selection to 7 and fire `select` → element with `[data-active]` has text `'Two. '`; textbox has class `text-transparent`.
  - `paragraph unit`: value `'a. b.\nc. d.'`, selection 8 → `[data-active]` text `'c. d.'`.
  - `mirror always matches the value`: type `'x\n'` with focus on → mirror `textContent` starts with `'x\n'` and the `[data-caret]` element exists after it.
  - `typewriter only: mirror is invisible`: `prefs.typewriter = true`, `focus: 'off'` → mirror has class `invisible`, textbox lacks `text-transparent`.
- [x] **Step 2:** `npx vitest run src/components/WritingSurface.test.tsx` → FAIL.
- [x] **Step 3: Implement** `WritingSurface`.
- [x] **Step 4:** run again → PASS.
- [x] **Step 5: Commit** `feat: dim everything but the current sentence or paragraph`

---

### Task 5: Typewriter scrolling

**Files:**
- Create: `src/lib/typewriter.ts`
- Test: `src/lib/typewriter.test.ts`

**Interfaces:**
- Produces:
  - `TYPEWRITER_LINE = 0.45`
  - `typewriterScrollY(m: { caretTop: number; caretHeight: number; scrollY: number; viewTop: number; viewHeight: number }): number` = `scrollY + caretTop + caretHeight / 2 - (viewTop + TYPEWRITER_LINE * viewHeight)`, clamped at ≥ 0.
  - `scrollCaretToLine(caret: HTMLElement): void` — reads `caret.getBoundingClientRect()`, `window.scrollY`, `visualViewport?.offsetTop ?? 0`, `visualViewport?.height ?? innerHeight`; calls `window.scrollTo({ top, behavior })` with `behavior: 'instant'` when `(prefers-reduced-motion: reduce)` matches, else `'smooth'`.

- [x] **Step 1: Write failing tests:**
  - `typewriterScrollY({ caretTop: 600, caretHeight: 30, scrollY: 100, viewTop: 0, viewHeight: 800 })` → `355`
  - with `viewTop: 50, viewHeight: 400` (keyboard up) and the rest same → `100 + 615 - 230` = `485`
  - `caretTop: 10, scrollY: 0` → `0` (clamped)
  - `scrollCaretToLine` calls `window.scrollTo` with `{ top: 355, behavior: 'smooth' }` given a stubbed rect `{ top: 600, height: 30 }`, `scrollY` 100, `innerHeight` 800, no `visualViewport`.
- [x] **Step 2:** `npx vitest run src/lib/typewriter.test.ts` → FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4:** run again → PASS.
- [x] **Step 5: Commit** `feat: typewriter scroll position`

---

### Task 6: Wire it into the canvas

**Files:**
- Modify: `src/pages/WritePage.tsx`
- Test: `src/pages/WritePage.test.tsx`

**Interfaces:**
- Consumes: `useWritingPrefs` (1), `SettingsSheet`, `SettingsPanel`, `WritingToggles` (3), `WritingSurface` (4), `scrollCaretToLine` (5).

Changes:
- Replace `writingArea` with `<WritingSurface …>`, passing the existing `onInput`, blur and Cmd/Ctrl+Enter handlers unchanged. `onCaretMove` → `if (prefs.typewriter && caretRef.current) scrollCaretToLine(caretRef.current)`.
- Typewriter on: column gets top padding `45dvh` and bottom padding `55dvh` above the prompt and below the text (prompt + text move together; on phones the prompt bar moves too). Off: today's padding.
- Phone footer: `Aa` button (accessible name `Writing settings`) on the left, Done on the right; `FontSwitch` removed from the footer. Opens `SettingsSheet`.
- Desktop bar left side: `FontSwitch`, `WritingToggles`, `Aa` button opening `SettingsPanel`.
- Closing sheet/panel refocuses the textarea, keeping the selection it had (store `selectionStart/End` before opening, restore after).
- Opening the sheet must not trigger the "focus at end" layout effect (it depends only on `done` and `wide` — keep it that way).

- [x] **Step 1: Update/add tests** in `src/pages/WritePage.test.tsx` (add `afterEach(() => localStorage.clear())`):
  - Update `the canvas shows prompt controls and the font switch` → phone shows `hide` and a button named `Writing settings`; clicking it shows dialog `Writing settings` containing `Duo`.
  - Update the desktop bar test's list to `['Duo', 'Focus', 'Typewriter', 'Writing settings', 'hide', 'something else', 'similar', 'browse', 'Done']`.
  - `changing settings mid-entry keeps the text and the cursor`: type `'One. Two.'`, set selection to 3, open settings, click `Sentence`, press Escape → textbox value `'One. Two.'`, has focus, `selectionStart === 3`, and `[data-active]` text is `'One. '`.
  - `typewriter scrolls the caret line on typing`: `setWritingPrefs({ typewriter: true })`, `vi.spyOn(window, 'scrollTo')`, type `'a'` → `scrollTo` called.
  - `typewriter does not scroll on a mouse click into the text`: same setup, `userEvent.pointer` click on the textbox → `scrollTo` not called.
- [x] **Step 2:** `npx vitest run src/pages/WritePage.test.tsx` → new/updated tests FAIL.
- [x] **Step 3: Implement** the changes above.
- [x] **Step 4:** `npm test` → all PASS.
- [x] **Step 5: Commit** `feat: focus and typewriter on the writing canvas`

---

### Task 7: Desktop type-to-start

**Files:**
- Modify: `src/pages/StartPage.tsx`, `src/pages/WritePage.tsx`
- Test: `src/pages/StartPage.test.tsx`, `src/pages/WritePage.test.tsx`

**Interfaces:**
- Consumes: `WIDE_QUERY` from `WritePage.tsx`, `useMediaQuery`.
- Produces: router state shape `{ text: string }` on navigation to `/write/<id>?mode=free`.

Changes:
- `<h1>type something</h1>` becomes `sr-only` on both layouts.
- Wide only: first choice is an autofocused one-row `<textarea>` with `aria-label="Just start typing something"`, placeholder `Just start typing something`, styled as the old first button (placeholder in `muted`), no resize, no wrap of the placeholder beyond the line. Its `onChange` navigates to `/write/${crypto.randomUUID()}?mode=free` with `state: { text: value }`. Match Figma node `29:1523` (read it with `get_design_context` after loading `figma:figma-design-to-code`).
- Phone: unchanged buttons.
- `WritePage`: when creating a new draft and `location.state?.text` is a non-empty string, the draft starts with that text; the `Editor` treats it as unsaved (schedule the normal debounced save on mount via `update({ text })`) and puts the cursor at the end (existing effect).

- [x] **Step 1: Write failing tests:**
  - StartPage (`pretendDesktop()` helper as in `WritePage.test.tsx:146`): `on a desktop, the first line is a focused text box` → textbox named `Just start typing something` has focus; no button named `Just type something`.
  - `typing there starts a free entry with that text`: `userEvent.type(box, 'H')` → location matches `/^\/write\/[0-9a-f-]{36}$/`, search `?mode=free`; then `await screen.findByRole('textbox', { name: 'Write' })` has value `'H'`, focus, `selectionStart === 1`; `waitFor` entry text in db is `'H'` (timeout 1500).
  - `pasting there carries the whole paste`: `userEvent.paste('Hello there')` into the box → canvas value `'Hello there'`.
  - Phone: existing tests still find button `Just type something` and heading `type something`.
- [x] **Step 2:** `npx vitest run src/pages/StartPage.test.tsx src/pages/WritePage.test.tsx` → FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4:** `npm test` → all PASS.
- [x] **Step 5: Commit** `feat: start typing straight away on the desktop start screen`

---

### Task 8: Check it in real browsers

**Files:** none unless fixes are needed (each fix gets a test where jsdom can express it, and its own commit).

- [x] **Step 1:** `npm run lint && npm run build` → no errors.
- [x] **Step 2:** Run the app (`run` skill / `npm run dev`) and, in desktop Chrome at ≥ 40rem and at phone width:
  - Focus Sentence and Paragraph: bright span follows typing, arrow keys and clicks; the visible text never doubles or shifts (mirror aligned) with each of Mono, Duo, Quattro, including long words and a trailing newline.
  - Typewriter: caret line stays near 45% while typing and arrowing; first line can reach that height; scrolling with the wheel and selecting with the mouse are not fought.
  - Both together; both off looks exactly as before.
  - Desktop start: typing, accented characters (dead keys), and paste all carry over.
- [x] **Step 3:** Report what was checked. Desktop Safari, iOS Safari and Android Chrome with Gboard need the owner's devices — list them as still to check, per the spec's release bar.

---

## Amendment tasks (run before Task 8)

Spec: see "Amendment — 27 Nov 2026" at the end of the spec. Exact copy: Focus options `Off`, `Typewriter`, `Sentence`, `Paragraph`; hint `Keeps the line you're typing in the middle of the screen. Sentence and Paragraph also dim the rest.`

### Task 9: Sentence stays bright until the next one starts

**Files:** Modify `src/lib/focusSpan.ts`, `src/lib/focusSpan.test.ts`

- [x] **Step 1: Change the expectation** (both Segmenter blocks): `focusSpan('One. ', 5, 5, 'sentence')` → `{ start: 0, end: 5 }`. Add: `focusSpan('One. Two', 8, 8, 'sentence')` → `{ start: 5, end: 8 }`; `focusSpan('One.', 4, 4, 'sentence')` → `{ start: 0, end: 4 }`; `focusSpan('One. \n', 6, 6, 'sentence')` → `{ start: 6, end: 6 }` (new empty paragraph: nothing bright). All other existing cases unchanged.
- [x] **Step 2:** `npx vitest run src/lib/focusSpan.test.ts` → the changed case FAILS.
- [x] **Step 3:** In the "position at paragraph end and last segment ends in whitespace" branch, return the last segment instead of the empty range.
- [x] **Step 4:** run again → PASS. **Step 5: Commit** `fix: keep a finished sentence bright until the next one starts`

### Task 10: One Focus choice, centred by default

**Files:** Modify `src/lib/prefs.ts`, `src/components/WritingSettings.tsx`, `src/components/WritingSurface.tsx`, `src/pages/WritePage.tsx` and their tests.

**Interfaces (replace Task 1's):**
- `type FocusSetting = 'off' | 'typewriter' | 'sentence' | 'paragraph'`; `type FocusKind = Exclude<FocusSetting, 'off'>`
- `type WritingPrefs = { focus: FocusSetting; lastFocus: FocusKind }`, defaults `{ focus: 'typewriter', lastFocus: 'typewriter' }`; keys `ts.focus`, `ts.lastFocus`. Setting `focus` to a kind also sets `lastFocus`.
- Helpers in `prefs.ts`: `isCentred(p: WritingPrefs): boolean` (`focus !== 'off'`), `dimUnit(p: WritingPrefs): 'sentence' | 'paragraph' | null`.
- `getWritingPrefs`, `setWritingPrefs`, `useWritingPrefs`, `resetWritingPrefsForTests` keep their names.

Behaviour:
- `WritingSurface`: layered when `isCentred(prefs)`; dims (textarea transparent, mirror visible) only when `dimUnit(prefs)` is non-null; Typewriter kind → mirror invisible (measure only). Stable-tree and selection-on-mount behaviour from Task 4 unchanged.
- `WritePage`: centring padding and `scrollCaretToLine` when `isCentred(prefs)`.
- Sheet: Font group, then Focus radio group (`Off`, `Typewriter`, `Sentence`, `Paragraph`) with the new hint; the `Typewriter scrolling` switch is removed.
- Desktop bar: `Focus` toggle (pressed when not off; click → `'off'` or `lastFocus`), `Aa`; the `Typewriter` toggle removed.

- [x] **Step 1: Update tests first:**
  - prefs: defaults are `{ focus: 'typewriter', lastFocus: 'typewriter' }`; `setWritingPrefs({ focus: 'paragraph' })` stores `ts.focus=paragraph`, `ts.lastFocus=paragraph`; `{ focus: 'off' }` keeps `lastFocus`; unknown stored values fall back; blocked storage still toggles; `isCentred`/`dimUnit` for all four values.
  - WritingSettings: `Typewriter` radio checked by default; clicking `Paragraph` sets it; no switch named `Typewriter scrolling`; Focus toggle off → on restores `lastFocus` (e.g. `paragraph`).
  - WritingSurface: `focus: 'off'` → no mirror (plain textarea); `'typewriter'` → mirror present with class `invisible`, textbox not `text-transparent`; `'sentence'`/`'paragraph'` → dimming as before.
  - WritePage: tests that relied on the old default (plain textarea, no centring) set `setWritingPrefs({ focus: 'off' })` first where they need it; desktop bar list becomes `['Duo', 'Focus', 'Writing settings', 'hide', 'something else', 'similar', 'browse', 'Done']`; `typewriter scrolls the caret line on typing` runs with the default prefs; a new test: default canvas is centred (column has the `45dvh` top padding class).
- [x] **Step 2:** `npm test` → updated tests FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4:** `npm test`, `npx tsc -b`, `npm run lint` → pass (only the pre-existing BrowsePrompts warning).
- [x] **Step 5: Commit** `feat: one Focus choice, centred by default`
