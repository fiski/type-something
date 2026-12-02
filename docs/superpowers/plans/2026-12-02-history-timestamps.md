# History Timestamps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** History rows show the created time and, when it is meaningfully later, the last-edited time. The read page footer shows the same note.

**Architecture:** A new optional `Entry.editedAt` is stamped inside `saveEntry` whenever the text changes. Display helpers in `src/lib/dates.ts` format the times, and both pages use them.

**Tech Stack:** React 19, Dexie, Vitest and Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-02-history-timestamps-design.md`

## Global Constraints

- "Edited" is shown only when `editedAt - createdAt > 60 * 60 * 1000`.
- Times use `en-GB` 24-hour `HH:MM`.
- A prompt change alone does not count as an edit. Entries without `editedAt` show no "edited" note.

## Review Focus

- Saving the same text again, for example after a prompt toggle or Done, must keep the old `editedAt`. Covered in Task 1.
- An entry imported with `editedAt` must survive import, and an entry without it must still import. Covered in Task 1.
- A legacy entry with no `editedAt` must render with no "edited" note. Covered in Task 2.
- Same-session edits within the hour must render with no "edited" note. Covered in Task 2.

---

### Task 1: Stamp `editedAt`

**Files:** `src/db/db.ts`, `src/db/entries.ts`, `src/db/backup.ts`, and their tests

**Interfaces:**
- Produces: `Entry.editedAt?: number`. `saveEntry` sets it to `now` when there is no stored row or `stored.text !== entry.text`. Otherwise it keeps `stored?.editedAt`.

- [ ] Test `saveEntry stamps editedAt only when the text changes`:
  - Save "a" at 10, then expect `editedAt` 10.
  - Save "a" again at 20, then expect 10.
  - Save "ab" at 30, then expect 30.
- [ ] Test `parseExport` accepts an entry with a numeric `editedAt` and rejects a string `editedAt`.
- [ ] Implement the field, the stamp, and `optional(v.editedAt, 'number')` in `isEntry`. Run `npx vitest run src/db` and expect PASS. Commit.

### Task 2: Show the times

**Files:** `src/lib/dates.ts`, `src/pages/HistoryPage.tsx`, `src/pages/ReadPage.tsx`, and their tests

**Interfaces:**
- Produces, in `dates.ts`:
  - `clockTime(ts): string` returns `"09:05"`.
  - `dayAndTime(ts, now): string` returns `"Yesterday, 09:05"`. This moves `ReadPage`'s `writtenAt` into `dates.ts`.
  - `editedLabel(entry: Pick<Entry,'createdAt'|'editedAt'>, now): string | null` returns `"edited Yesterday, 09:05"`, or null under the one-hour rule.

- [ ] Tests in `dates.test.ts` for `editedLabel`:
  - no `editedAt` gives null
  - 59 minutes after created gives null
  - 2 hours later gives `"edited Today, HH:MM"`
- [ ] History test: a row created 08:00 and edited the next day 09:10 reads `08:00 · edited Today, 09:10 · N words`. A row edited within the hour shows no "edited".
- [ ] Read page test: the footer reads `4 words · Yesterday, 09:05 · edited Today, 10:00` when edited later.
- [ ] Implement:
  - The history meta line starts with `clockTime(createdAt)`, then the optional edited label, then the existing parts, all joined with ` · `.
  - The read footer appends ` · ${editedLabel}` when the label isn't null.
- [ ] Run `npm test`, `npm run lint` and `npm run build`. Expect them all to pass. Commit.
