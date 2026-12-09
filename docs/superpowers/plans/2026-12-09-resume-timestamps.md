# Resume Timestamps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When someone types at the end of an existing entry after an hour or more since its text last changed, insert a `— 14:32` time line before what they typed.

**Architecture:** A pure helper in `src/lib/resumeStamp.ts` decides whether a change earns a stamp and builds its text. `WritePage` tracks the last text change in a ref (seeded from the entry's `editedAt ?? updatedAt`). In `onInput` it asks the helper, then inserts the stamp at the old end of the text with `document.execCommand('insertText')`, which keeps browser undo working. Where that isn't available (jsdom), it falls back to `update({ text })`. During IME composition (Android keyboards) the insert waits for `compositionend`.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library, Dexie.

**Spec:** `docs/superpowers/specs/2026-12-09-resume-timestamps-design.md`

## Global Constraints

- The gap is **1 hour** (`60 * 60 * 1000` ms) and is inclusive (`>=`).
- The stamp line is `— HH:MM` (em dash, space, 24-hour time from `clockTime`). When the day differs from the previous text change, it reads `— Wed 10 Dec, 08:15`. Absolute days only, never "Today" or "Yesterday", because the line stays in the text.
- Blank line before and after the stamp line. Existing trailing newlines count toward the separator; add only what's missing.
- Fires only when: the old text isn't blank, the new text is the old text plus an addition at the end, and the caret is at the end.

## Review Focus

- Pressing Enter twice and then typing after a gap: the old text ends in `\n\n`, so the stamp adds no extra blank lines before itself.
- Keeping one tab open across lunch: the ref, not the stored `editedAt`, gates the stamp, so a second hour-long pause in the same tab stamps again, and typing that continues does not.
- Pasting at the end after a gap stamps once, before the pasted text.
- Typing in the middle of the text after a gap doesn't stamp, and doesn't block a later stamp at the end within the same sitting. That stays as specified: the mid-text edit counts as a text change, so a stamp now needs another hour's gap.
- A new entry never stamps, even when the start-screen text it opens with is old.

---

### Task 1: Stamp helper and absolute day label

**Files:**
- Modify: `src/lib/dates.ts` (add `absoluteDay`, and have `dayLabel` use it for its non-relative branch)
- Create: `src/lib/resumeStamp.ts`
- Test: `src/lib/resumeStamp.test.ts`, `src/lib/dates.test.ts`

**Interfaces:**
- Produces: `absoluteDay(ts: number, now: number): string`, for example `"Wed 10 Dec"`, with the year appended when it isn't `now`'s year.
- Produces: `RESUME_GAP_MS = 3_600_000`
- Produces: `resumeStamp(prev: string, next: string, caret: number, lastChange: number, now: number): string | null` returns the text to insert at `prev.length`, or null.

- [ ] **Step 1: Write failing tests** in `resumeStamp.test.ts`, using local-time `new Date(2026, 11, 9, 14, 32).getTime()` as `now`:
  - `'stamps text added at the end after an hour'`: `resumeStamp('Morning.', 'Morning.A', 9, now - RESUME_GAP_MS, now)` is `'\n\n— 14:32\n\n'`
  - `'existing trailing newlines count toward the gap'`: prev `'a\n'` gives `'\n— 14:32\n\n'`; prev `'a\n\n'` gives `'— 14:32\n\n'`
  - `'no stamp under an hour'`: lastChange `now - RESUME_GAP_MS + 1` gives null
  - `'no stamp on blank text'`: prev `'  \n'` gives null
  - `'no stamp for edits that are not at the end'`: next `'XMorning.'` with caret 1 gives null; next `'Morning.A'` with caret 8 gives null; a deletion (next shorter) gives null
  - `'a different day shows the day'`: lastChange the previous evening gives `'\n\n— Wed 9 Dec, 14:32\n\n'`. Check the actual weekday of 2026-12-09 and use it.
  - In `dates.test.ts`: `absoluteDay` returns `'Wed 9 Dec'` style for the same year and appends the year otherwise.
- [ ] **Step 2:** `npx vitest run src/lib/resumeStamp.test.ts src/lib/dates.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `absoluteDay` and `resumeStamp`. The day comparison uses the start-of-day of `lastChange` and of `now`.
- [ ] **Step 4:** Re-run. Expected: PASS, and existing `dayLabel` tests still pass.
- [ ] **Step 5:** Commit `Add resumeStamp helper`.

### Task 2: Wire it into the write page

**Files:**
- Modify: `src/pages/WritePage.tsx` (`onInput` near line 387, plus a ref and a composition listener)
- Test: `src/pages/WritePage.test.tsx`

**Interfaces:**
- Consumes: `resumeStamp`, `RESUME_GAP_MS` from Task 1.

- [ ] **Step 1: Write failing tests.** Seed an entry with `saveEntry` at a time two hours ago (text `'Morning.'`), so that `editedAt` is two hours old, then open `/write/${ID}`:
  - `'typing at the end after an hour adds a time line first'`: `userEvent.type(box, 'X')` gives a value matching `/^Morning\.\n\n— \d\d:\d\d\n\nX$/`, and only one stamp after typing `'YZ'` as well
  - `'typing at the end within the hour adds no time line'`: seed 30 minutes ago; the value is `'Morning.X'`
  - `'a new entry never gets a time line'`: `/write/${ID}?mode=free`, type `'hi'`; the value is `'hi'`
  - `'the stamped text is saved'`: after the debounce, `getEntry(ID).text` contains `'— '`
- [ ] **Step 2:** `npx vitest run src/pages/WritePage.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement:
  - `lastChange = useRef(initial.editedAt ?? initial.updatedAt)`. For a new entry (`openedAsNew`), use `Infinity`-safe logic so it never stamps: set it to `Date.now()`.
  - In `onInput(text)`: read `prev = entryRef.current.text` and `caret = textarea.current?.selectionEnd ?? text.length`, then `stamp = resumeStamp(prev, text, caret, lastChange.current, Date.now())`. Set `lastChange.current = Date.now()` and do the normal update. If there's a stamp, call `insertStamp(prev.length, stamp)`, deferred with `queueMicrotask`, or on `compositionend` while composing (track it with a `composing` ref set by native `compositionstart`/`compositionend` listeners on the textarea).
  - `insertStamp(at, stamp)`: focus without scroll, `setSelectionRange(at, at)`, try `document.execCommand?.('insertText', false, stamp)`, then put the caret at the end. If execCommand is missing or returns false, call `update({ text: cur.slice(0, at) + stamp + cur.slice(at) })` and set the caret to the end after the commit.
- [ ] **Step 4:** Run `npm test`, `npm run lint` and `npm run build`. Expected: all pass.
- [ ] **Step 5:** Commit `Stamp the time when resuming an entry after an hour`. Tick it off in `docs/improvements.md` if it's listed there (it isn't, so skip).
