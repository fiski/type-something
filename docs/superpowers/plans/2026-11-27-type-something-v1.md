# type-something v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local-only, installable writing app: pick "just type" or "give me a prompt", write on a calm canvas, press Done, browse history. No accounts, no server.

**Architecture:** Vite single-page React app. Entries live in IndexedDB through Dexie; prompts are a bundled JSON file. Pure logic (prompts, word count, active time, copy, date labels, backup merge) sits in small tested modules; pages read the database with `useLiveQuery`.

**Tech Stack:** Vite, React, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), React Router (`react-router`), Dexie + `dexie-react-hooks`, `vite-plugin-pwa`, Vitest + jsdom + React Testing Library + `fake-indexeddb`.

**Spec:** `docs/superpowers/specs/2026-11-27-type-something-design.md`

## Global Constraints

- Background `#F7F7F7`, text `#191919`. Muted tone: `#191919` at ~45% opacity.
- Fonts: iA Writer Mono / Duo / Quattro from `public/fonts/fonts.css`; default writing font **Duo**. Keep each family's `LICENSE.md` next to its files.
- Plain text only. No formatting, no Markdown rendering.
- No accounts, no network calls, no analytics. Everything works offline.
- No streaks, goals, badges or nagging copy anywhere.
- Entries are persisted only once `text.trim() !== ''`. Deletes are tombstones (`deletedAt`), never hard deletes.
- IDs via `crypto.randomUUID()`; timestamps are epoch ms; `updatedAt` bumped on every save.
- Use the latest package versions; where a peer-dependency conflict appears (e.g. `vite-plugin-pwa` vs Vite), use the newest version that resolves cleanly and note it in the commit message.
- Copy is exact as written in this plan (owner may edit later).

## Review Focus

1. **Tab closed within the 400 ms debounce** → the text typed so far is in IndexedDB (flush on `pagehide`/`visibilitychange`/`blur`). Test in Task 7.
2. **Reload `/write/:id` before typing anything** (draft never persisted) → empty canvas in the mode from `?mode=`, no crash. Test in Task 7.
3. **Opening a tombstoned or unknown id that has no `?mode=`** (stale History tab after delete) → redirect to `/`. Test in Task 7.
4. **Importing a malformed or foreign JSON file** → rejected with a message, database unchanged. Test in Task 5.
5. **Entry whose `promptId` no longer exists in `prompts.json`** → canvas shows the stored `promptText`; "similar" falls back to a random new prompt. Tests in Task 2 and Task 8.

---

## File Structure

```
index.html                       links /fonts/fonts.css
vite.config.ts                   react, tailwind, pwa, vitest config
public/fonts/…                   moved from fonts/ (git mv)
public/icon.svg, pwa-*.png       placeholder icons (Task 11)
src/main.tsx                     createBrowserRouter(routes)
src/routes.tsx                   route table: / , /write/:id , /history
src/index.css                    Tailwind import + tokens + font switch vars
src/test/setup.ts                jest-dom, fake-indexeddb/auto, db reset
src/lib/words.ts                 countWords
src/lib/activeTime.ts            createActiveTimer
src/lib/doneCopy.ts              doneCopy, formatDuration
src/lib/dates.ts                 dayLabel
src/lib/prefs.ts                 getFont, setFont, applyFont
src/prompts/prompts.json         ~100 hand-written prompts
src/prompts/prompts.ts           Prompt type, PROMPTS, getPrompt, promptOfTheDay, newPrompt, similarPrompt, CATEGORIES
src/db/db.ts                     Dexie instance + Entry type
src/db/entries.ts                newDraft, saveEntry, getEntry, listEntries, deleteEntry, discardIfEmpty, markFinished, latestUnfinished, requestPersistence
src/db/backup.ts                 buildExport, parseExport, mergeEntries, exportAll, importFromText
src/pages/StartPage.tsx
src/pages/WritePage.tsx          canvas, autosave, Done trigger, controls fade
src/components/PromptBar.tsx     prompt line + hide/show/new/similar/browse
src/components/BrowsePrompts.tsx
src/components/FontSwitch.tsx
src/components/DoneScreen.tsx
src/pages/HistoryPage.tsx
```

Tests sit next to their module as `*.test.ts(x)`.

---

### Task 1: Project setup

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`, `src/main.tsx`, `src/routes.tsx`, `src/index.css`, `src/test/setup.ts`, `src/routes.test.tsx`, `.gitignore`
- Move: `fonts/` → `public/fonts/` (`git mv`)

**Interfaces:**
- Produces: `routes: RouteObject[]` from `src/routes.tsx` (pages are placeholders rendering an `<h1>` until their tasks); Tailwind colour utilities `bg-bg`, `text-fg`, `text-muted`; CSS var `--font-text`; `npm test` (vitest run), `npm run dev`, `npm run build`.

- [ ] **Step 1: Scaffold** with `npm create vite@latest . -- --template react-ts` in the repo root (keep existing `docs/`, `fonts/`). Remove the template's demo assets/CSS. Install `react-router dexie dexie-react-hooks`, dev: `tailwindcss @tailwindcss/vite vitest jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom fake-indexeddb`.
- [ ] **Step 2: Move fonts** — `git mv fonts public/fonts`; in `index.html` add `<link rel="stylesheet" href="/fonts/fonts.css">`, `<html lang="en">`, `<title>type something</title>`, `<meta name="theme-color" content="#F7F7F7">`.
- [ ] **Step 3: Tokens** in `src/index.css`: `@import "tailwindcss";` then `@theme { --color-bg: #F7F7F7; --color-fg: #191919; --color-muted: rgb(25 25 25 / 0.45); }`; `:root { --font-text: "iA Writer Duo", ui-monospace, monospace; }`, `:root[data-font="mono"]` → `"iA Writer Mono"`, `[data-font="quattro"]` → `"iA Writer Quattro"`; `body { background: var(--color-bg); color: var(--color-fg); font-family: var(--font-text); }`.
- [ ] **Step 4: Vitest config** in `vite.config.ts`: `test: { environment: 'jsdom', setupFiles: ['src/test/setup.ts'], globals: true }`. `setup.ts` imports `@testing-library/jest-dom/vitest` and `fake-indexeddb/auto`. Scripts: `"test": "vitest run"`.
- [ ] **Step 5: Write the failing smoke test** `src/routes.test.tsx`:

```tsx
test.each([['/', /type something/i], ['/history', /history/i], ['/write/abc?mode=free', /write/i]])(
  'route %s renders', async (path, heading) => {
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
  })
```

- [ ] **Step 6: Run** `npm test` — Expected: FAIL (`routes` not defined).
- [ ] **Step 7: Implement** `routes` with placeholder pages (`<h1>type something</h1>`, `<h1>History</h1>`, `<h1 className="sr-only">Write</h1>`); `main.tsx` renders `RouterProvider` with `createBrowserRouter(routes)`.
- [ ] **Step 8: Verify** `npm test` PASS; `npm run build` succeeds; `npm run dev` page shows `#F7F7F7` background and Duo font (check computed style in devtools).
- [ ] **Step 9: Commit** `chore: scaffold Vite React app with Tailwind, router, tests; move fonts to public/`.

### Task 2: Prompts

**Files:**
- Create: `src/prompts/prompts.json`, `src/prompts/prompts.ts`, `src/prompts/prompts.test.ts`

**Interfaces:**
- Produces:
  - `type Category = 'question' | 'memory' | 'observation' | 'imagine' | 'gratitude' | 'opinion'`
  - `type Prompt = { id: string; category: Category; text: string }`
  - `PROMPTS: Prompt[]`, `CATEGORIES: Category[]`
  - `getPrompt(id: string): Prompt | undefined`
  - `promptOfTheDay(date: Date, prompts = PROMPTS): Prompt`
  - `newPrompt(currentId: string | undefined, rng = Math.random, prompts = PROMPTS): Prompt`
  - `similarPrompt(currentId: string | undefined, rng = Math.random, prompts = PROMPTS): Prompt`

- [ ] **Step 1: Write failing tests:**

```ts
test('data: ~100 prompts, unique kebab ids, every category used', () => {
  expect(PROMPTS.length).toBeGreaterThanOrEqual(90)
  expect(new Set(PROMPTS.map(p => p.id)).size).toBe(PROMPTS.length)
  PROMPTS.forEach(p => expect(p.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/))
  CATEGORIES.forEach(c => expect(PROMPTS.some(p => p.category === c)).toBe(true))
})
test('promptOfTheDay is stable within a local day and varies across days', () => {
  expect(promptOfTheDay(new Date(2026, 10, 27, 0, 5)).id).toBe(promptOfTheDay(new Date(2026, 10, 27, 23, 55)).id)
  const ids = new Set(Array.from({ length: 30 }, (_, i) => promptOfTheDay(new Date(2026, 0, 1 + i)).id))
  expect(ids.size).toBeGreaterThan(10)
})
test('newPrompt never returns the current one', () => {
  const cur = PROMPTS[0].id
  for (let i = 0; i < 200; i++) expect(newPrompt(cur).id).not.toBe(cur)
})
test('similarPrompt stays in category and never repeats', () => {
  const cur = PROMPTS[0]
  for (let i = 0; i < 200; i++) { const p = similarPrompt(cur.id); expect(p.id).not.toBe(cur.id); expect(p.category).toBe(cur.category) }
})
test('similarPrompt falls back to newPrompt for an unknown id', () => {
  expect(PROMPTS).toContainEqual(similarPrompt('no-longer-exists'))
})
```

- [ ] **Step 2: Run** `npm test -- prompts` — Expected: FAIL (module missing).
- [ ] **Step 3: Write `prompts.json`**: ~100 short English prompts across the six categories (roughly even), warm and low-pressure, no "you should". IDs are slugs of the text. Example: `{ "id": "notice-on-the-way", "category": "observation", "text": "What did you notice on the way here?" }`.
- [ ] **Step 4: Implement `prompts.ts`.** Prompt of the day: format the local date as `YYYY-MM-DD`, hash with djb2 (`h = 5381; h = (h * 33) ^ charCode`, kept unsigned with `>>> 0`), index `h % prompts.length`. `similarPrompt` falls back to `newPrompt` when the id is unknown or the category has no other prompt.
- [ ] **Step 5: Run** `npm test -- prompts` — Expected: PASS.
- [ ] **Step 6: Commit** `feat: add hand-written prompts and prompt selection`.

### Task 3: Small pure helpers

**Files:**
- Create: `src/lib/words.ts`, `src/lib/activeTime.ts`, `src/lib/doneCopy.ts`, `src/lib/dates.ts`, `src/lib/prefs.ts` + a `.test.ts` for each

**Interfaces:**
- Produces:
  - `countWords(text: string): number` — split on whitespace.
  - `createActiveTimer(): { tick(now: number): void; elapsedMs(): number }`; constants `IDLE_GAP_MS = 60_000`, `FIRST_KEY_MS = 2_000`.
  - `formatDuration(ms: number): string`; `doneCopy(a: { isNew: boolean; wordsAdded: number; totalWords: number; activeMs: number }): { headline: string; total?: string }`; `DONE_REASSURANCE = "It's saved. You can always come back and type more."`
  - `dayLabel(ts: number, now: number): string`
  - `type FontChoice = 'mono' | 'duo' | 'quattro'`; `getFont(): FontChoice`; `setFont(f: FontChoice): void`; `applyFont(f: FontChoice): void` (sets `document.documentElement.dataset.font`). Storage key `ts.font`.

- [ ] **Step 1: Write failing tests:**

```ts
// words
expect(countWords('')).toBe(0); expect(countWords('  \n ')).toBe(0); expect(countWords(' one  two\nthree ')).toBe(3)
// activeTime
const t = createActiveTimer(); t.tick(0); t.tick(10_000); t.tick(200_000); t.tick(205_000)
expect(t.elapsedMs()).toBe(2_000 + 10_000 + 5_000)   // 190 s gap ignored
// doneCopy
expect(formatDuration(59_999)).toBe('under a minute'); expect(formatDuration(60_000)).toBe('1 minute'); expect(formatDuration(9 * 60_000 + 20_000)).toBe('9 minutes')
expect(doneCopy({ isNew: true, wordsAdded: 312, totalWords: 312, activeMs: 9 * 60_000 })).toEqual({ headline: 'You wrote 312 words in 9 minutes.' })
expect(doneCopy({ isNew: true, wordsAdded: 1, totalWords: 1, activeMs: 3_000 }).headline).toBe('You wrote 1 word in under a minute.')
expect(doneCopy({ isNew: false, wordsAdded: 45, totalWords: 357, activeMs: 180_000 })).toEqual({ headline: 'You added 45 words in 3 minutes.', total: '357 words in total.' })
expect(doneCopy({ isNew: false, wordsAdded: 0, totalWords: 40, activeMs: 0 }).headline).toBe('You added 0 words in under a minute.')
// dates (now = Thu 27 Nov 2026 15:00 local)
const now = new Date(2026, 10, 27, 15).getTime()
expect(dayLabel(new Date(2026, 10, 27, 1).getTime(), now)).toBe('Today')
expect(dayLabel(new Date(2026, 10, 26, 23).getTime(), now)).toBe('Yesterday')
expect(dayLabel(new Date(2026, 10, 24, 9).getTime(), now)).toBe('Tue 24 Nov')
expect(dayLabel(new Date(2025, 10, 24, 9).getTime(), now)).toBe('Mon 24 Nov 2025')
// prefs
expect(getFont()).toBe('duo'); setFont('mono'); expect(getFont()).toBe('mono')
vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') }); expect(getFont()).toBe('duo')
```

- [ ] **Step 2: Run** `npm test -- lib` — Expected: FAIL.
- [ ] **Step 3: Implement** each module. `formatDuration`: `< 60 000` → `under a minute`, else `Math.round(ms / 60 000)` with singular at 1. `dayLabel` builds the string from `toLocaleDateString('en-GB', { weekday: 'short' })` etc. so commas never appear; year only when it differs from `now`'s year. `prefs` wraps every storage access in try/catch and ignores unknown stored values.
- [ ] **Step 4: Run** `npm test -- lib` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: add word count, active time, done copy, date labels, font prefs`.

### Task 4: Entry storage

**Files:**
- Create: `src/db/db.ts`, `src/db/entries.ts`, `src/db/entries.test.ts`
- Modify: `src/test/setup.ts` (clear all tables in `beforeEach`)

**Interfaces:**
- Consumes: `Prompt`, `promptOfTheDay` (Task 2).
- Produces:
  - `type EntryMode = 'free' | 'prompted'`; `type Entry` exactly as in the spec's Data section.
  - `db` (Dexie `'type-something'`, table `entries: 'id, updatedAt, createdAt, deletedAt'`).
  - `newDraft(mode: EntryMode, now = Date.now(), id = crypto.randomUUID()): Entry` — prompted: day's prompt attached, `promptHidden: false`; free: no prompt, `promptHidden: true`.
  - `saveEntry(e: Entry, now = Date.now()): Promise<'saved' | 'skipped'>`
  - `getEntry(id: string): Promise<Entry | undefined>` (returns tombstoned too)
  - `listEntries(): Promise<Entry[]>` — non-tombstoned, `createdAt` desc
  - `deleteEntry(id: string, now = Date.now()): Promise<void>`
  - `discardIfEmpty(id: string, now = Date.now()): Promise<void>`
  - `markFinished(id: string, now = Date.now()): Promise<void>`
  - `latestUnfinished(): Promise<Entry | undefined>` — most recent by `updatedAt` among non-tombstoned; returned only if it has no `finishedAt`
  - `requestPersistence(): Promise<void>` — calls `navigator.storage?.persist?.()` once per page load, swallows errors

- [ ] **Step 1: Write failing tests:**

```ts
test('blank draft is not persisted', async () => {
  const d = newDraft('free'); expect(await saveEntry({ ...d, text: '  \n' })).toBe('skipped'); expect(await getEntry(d.id)).toBeUndefined()
})
test('save persists and bumps updatedAt', async () => {
  const d = newDraft('prompted', 1); await saveEntry({ ...d, text: 'hi' }, 50)
  expect(await getEntry(d.id)).toMatchObject({ text: 'hi', createdAt: 1, updatedAt: 50, mode: 'prompted', promptHidden: false })
  expect((await getEntry(d.id))!.promptText).toBeTruthy()
})
test('once persisted, an emptied entry still saves (no mid-edit delete)', async () => {
  const d = newDraft('free'); await saveEntry({ ...d, text: 'x' }); expect(await saveEntry({ ...d, text: '' })).toBe('saved')
  expect((await getEntry(d.id))!.deletedAt).toBeUndefined()
})
test('discardIfEmpty tombstones empty persisted entries only', async () => {
  const a = newDraft('free'); await saveEntry({ ...a, text: 'x' }); await saveEntry({ ...a, text: '' }); await discardIfEmpty(a.id, 9)
  const b = newDraft('free'); await saveEntry({ ...b, text: 'keep' }); await discardIfEmpty(b.id)
  expect((await getEntry(a.id))!.deletedAt).toBe(9); expect((await getEntry(b.id))!.deletedAt).toBeUndefined()
})
test('listEntries hides tombstones, newest first', async () => { /* three entries createdAt 1,2,3; delete #2; expect ids [3,1] */ })
test('latestUnfinished', async () => {
  const a = newDraft('free', 1); await saveEntry({ ...a, text: 'a' }, 1)
  expect((await latestUnfinished())!.id).toBe(a.id)
  await markFinished(a.id, 2); expect(await latestUnfinished()).toBeUndefined()
})
```

- [ ] **Step 2: Run** `npm test -- db/entries` — Expected: FAIL.
- [ ] **Step 3: Implement** `db.ts` and `entries.ts`. `saveEntry` skips only when the text is blank **and** no row with that id exists. `saveEntry` calls `requestPersistence()` on its first `'saved'`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: store entries in IndexedDB with tombstones`.

### Task 5: Export and import

**Files:**
- Create: `src/db/backup.ts`, `src/db/backup.test.ts`

**Interfaces:**
- Consumes: `Entry`, `db`, `listEntries` (Task 4).
- Produces:
  - `type ExportFile = { app: 'type-something'; version: 1; exportedAt: number; entries: Entry[] }`
  - `buildExport(entries: Entry[], now = Date.now()): ExportFile` — drops tombstoned
  - `parseExport(text: string): ExportFile` — throws `ImportError` (exported class, message `"This file isn't a type something backup."`)
  - `mergeEntries(local: Entry[], incoming: Entry[]): Entry[]` — returns only rows to write: unknown ids, or `incoming.updatedAt > local.updatedAt`
  - `exportAll(now = Date.now()): Promise<{ filename: string; blob: Blob }>` — filename `type-something-YYYY-MM-DD.json` (local date)
  - `importFromText(text: string): Promise<{ added: number; updated: number }>`

- [ ] **Step 1: Write failing tests:**

```ts
test('export excludes tombstones', () => {
  expect(buildExport([e({ id: 'a' }), e({ id: 'b', deletedAt: 5 })], 7)).toEqual({ app: 'type-something', version: 1, exportedAt: 7, entries: [e({ id: 'a' })] })
})
test('merge: newer wins, older ignored, unknown added', () => {
  const local = [e({ id: 'a', updatedAt: 5 }), e({ id: 'b', updatedAt: 5 })]
  const incoming = [e({ id: 'a', updatedAt: 9 }), e({ id: 'b', updatedAt: 1 }), e({ id: 'c', updatedAt: 1 })]
  expect(mergeEntries(local, incoming).map(x => x.id).sort()).toEqual(['a', 'c'])
})
test.each(['not json', '{}', '{"app":"other","version":1,"entries":[]}', '{"app":"type-something","version":2,"entries":[]}',
  '{"app":"type-something","version":1,"entries":[{"id":1}]}'])('rejects %s', s => expect(() => parseExport(s)).toThrow(ImportError))
test('import with a bad file leaves the db unchanged', async () => {
  await saveEntry({ ...newDraft('free'), text: 'mine' }); await expect(importFromText('{}')).rejects.toThrow(ImportError)
  expect(await listEntries()).toHaveLength(1)
})
test('round trip', async () => { /* save 2 entries, exportAll, clear db, importFromText(await blob.text()) → { added: 2, updated: 0 } */ })
```

(`e()` is a test helper building a full valid `Entry` with overrides.)

- [ ] **Step 2: Run** `npm test -- backup` — Expected: FAIL.
- [ ] **Step 3: Implement.** `parseExport` validates every entry's required fields and types (`id` string, `text` string, numeric `createdAt`/`updatedAt`/`activeMs`, `mode` in the enum, `promptHidden` boolean). `importFromText` compares against **all** local rows, tombstones included, and writes in one `bulkPut` transaction.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: export and import entries as a versioned JSON backup`.

### Task 6: Start page

**Files:**
- Create: `src/pages/StartPage.tsx`, `src/pages/StartPage.test.tsx`
- Modify: `src/routes.tsx`

**Interfaces:**
- Consumes: `latestUnfinished` (Task 4).
- Produces: navigation contract `"/write/<uuid>?mode=free|prompted"` for a new entry, `"/write/<id>"` to reopen one.

- [ ] **Step 1: Write failing tests** (render via `createMemoryRouter(routes)`):
  - heading `type something`; buttons `Just type something`, `Give me something to type about`; link `History` → `/history`.
  - clicking `Give me something to type about` lands on a path matching `/^\/write\/[0-9a-f-]{36}\?mode=prompted$/` (assert via `router.state.location`); `Just type something` → `?mode=free`.
  - no unfinished entry → no `Continue` link; with an unfinished entry whose text is `"I woke up and the light was strange\nsecond line"` → link with accessible name `Continue: "I woke up and the light was strange"` pointing at `/write/<id>`; first line truncated to 60 chars with `…`.
- [ ] **Step 2: Run** `npm test -- StartPage` — Expected: FAIL.
- [ ] **Step 3: Implement** with `useLiveQuery(latestUnfinished)`. Layout per the spec sketch: centred, generous whitespace, buttons as plain text links styled large, no boxes needed.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: start page with two ways in and continue link`.

### Task 7: Canvas — writing, autosave, Done trigger

**Files:**
- Create: `src/pages/WritePage.tsx`, `src/pages/WritePage.test.tsx`
- Modify: `src/routes.tsx`

**Interfaces:**
- Consumes: `newDraft`, `getEntry`, `saveEntry`, `discardIfEmpty`, `markFinished`, `countWords`, `createActiveTimer`.
- Produces: `WritePage` holds `entry: Entry` in state and passes `entry` + `onChange(patch: Partial<Entry>)` to `PromptBar` (Task 8); on Done it renders `DoneScreen` (Task 9) with `{ isNew, wordsAdded, totalWords, activeMs, onKeepTyping(), onBack() }`. Until Task 9 exists, render the headline text from `doneCopy` directly.

- [ ] **Step 1: Write failing tests** (fake timers where noted):
  - `/write/<new id>?mode=free` → empty, focused `textbox` (label `Write`), nothing in db.
  - type `hello world`, advance 400 ms → db row with `text: 'hello world'`.
  - type `abc` then immediately `fireEvent(window, new Event('pagehide'))` (no timer advance) → db has `abc`. **(Review Focus 1)**
  - reload: unmount and render `/write/<same id>?mode=prompted` before any typing → empty canvas, no crash, still nothing in db. **(Review Focus 2)**
  - existing entry `/write/<id>` → textarea shows its text, cursor at end (`selectionStart === text.length`).
  - tombstoned id, and unknown id without `?mode=` → router location becomes `/`. **(Review Focus 3)**
  - `Done` button and `Meta+Enter` / `Control+Enter` → `markFinished` called, Done view shows `You wrote 2 words in under a minute.`
  - Done with blank text on a new draft → navigates to `/`, nothing in db; on a persisted entry emptied → tombstoned, navigates to `/`.
  - leaving the page (unmount) with a persisted-then-emptied entry → tombstoned.
  - controls fade: after typing, the controls container has `data-faded="true"`; after `mousemove` or 1 500 ms without input, `data-faded="false"`.
- [ ] **Step 2: Run** `npm test -- WritePage` — Expected: FAIL.
- [ ] **Step 3: Implement.** Load with `getEntry(id)`; absent + valid `?mode=` → `newDraft(mode, Date.now(), id)`; absent without mode or tombstoned → `<Navigate to="/" replace />`. Autosave: debounce 400 ms; flush on `blur`, `visibilitychange` (hidden), `pagehide`, and unmount; then `discardIfEmpty` on unmount. Session baseline: `startWords = countWords(text)` and a fresh `createActiveTimer()` when the canvas opens; `tick(Date.now())` on each input; `isNew` = entry had no row when the canvas opened; on Done also add `elapsedMs()` to `entry.activeMs`. Textarea: plain `<textarea>`, no spellcheck styling changes, centred column `max-w-[66ch]`, `font-family: var(--font-text)`, ~20px/1.6. Keep the Done button above the phone keyboard by offsetting it with `window.visualViewport` (`height + offsetTop` vs `innerHeight`) on `resize`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Manual check** in `npm run dev` on a narrow window: type, close tab, reopen via Start → Continue shows the text.
- [ ] **Step 6: Commit** `feat: writing canvas with autosave and Done`.

### Task 8: Prompt bar, browse panel, font switch

**Files:**
- Create: `src/components/PromptBar.tsx`, `src/components/BrowsePrompts.tsx`, `src/components/FontSwitch.tsx`, `src/components/PromptBar.test.tsx`, `src/components/FontSwitch.test.tsx`
- Modify: `src/pages/WritePage.tsx`

**Interfaces:**
- Consumes: `PROMPTS`, `CATEGORIES`, `getPrompt`, `promptOfTheDay`, `newPrompt`, `similarPrompt` (Task 2); `getFont`, `setFont`, `applyFont` (Task 3); `entry`/`onChange` from Task 7.
- Produces: `<PromptBar entry onChange />`, `<FontSwitch />`.

- [ ] **Step 1: Write failing tests** (`PromptBar` rendered alone with a spy `onChange`):
  - prompted entry → shows `promptText` and buttons `hide`, `new`, `similar`, `browse`.
  - `hide` → `onChange({ promptHidden: true })`; when hidden only `show` is visible and the text is not.
  - free entry with no prompt, `show` → `onChange` with `promptHidden: false` and today's prompt id/text.
  - `new` / `similar` → `onChange` with a different `promptId` and matching `promptText` (similar: same category).
  - entry with `promptId: 'no-longer-exists', promptText: 'Old prompt'` → shows `Old prompt`; `similar` still produces a valid prompt. **(Review Focus 5)**
  - `browse` → dialog listing every prompt under its category heading; clicking one → `onChange` with that prompt and the dialog closes; `Escape` closes it.
  - `FontSwitch`: shows `Mono`, `Duo`, `Quattro` with `Duo` pressed by default; clicking `Mono` sets `document.documentElement.dataset.font === 'mono'` and persists via `setFont`.
- [ ] **Step 2: Run** `npm test -- components` — Expected: FAIL.
- [ ] **Step 3: Implement** and mount both in the canvas controls row (they fade with the other controls). Browse uses a native `<dialog>`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: prompt controls, prompt browser and font switch`.

### Task 9: Done screen

**Files:**
- Create: `src/components/DoneScreen.tsx`, `src/components/DoneScreen.test.tsx`
- Modify: `src/pages/WritePage.tsx`

**Interfaces:**
- Consumes: `doneCopy`, `DONE_REASSURANCE` (Task 3); props from Task 7.

- [ ] **Step 1: Write failing tests:**
  - new entry → `You wrote 312 words in 9 minutes.` then `It's saved. You can always come back and type more.`; buttons `Keep typing`, `Back to start`.
  - reopened → `You added 45 words in 3 minutes.` and `357 words in total.`
  - `Keep typing` → `onKeepTyping` called; in `WritePage` the textarea is back, focused, cursor at end, and a second Done reports only words added since the first Done's baseline reset.
  - `Back to start` → `onBack` → router at `/`.
- [ ] **Step 2: Run** `npm test -- DoneScreen` — Expected: FAIL.
- [ ] **Step 3: Implement** centred, quiet, no animation beyond a short fade-in. Focus `Keep typing` on mount.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: Done screen`.

### Task 10: History

**Files:**
- Create: `src/pages/HistoryPage.tsx`, `src/pages/HistoryPage.test.tsx`, `src/app.flow.test.tsx`
- Modify: `src/routes.tsx`

**Interfaces:**
- Consumes: `listEntries`, `deleteEntry` (Task 4); `exportAll`, `importFromText`, `ImportError` (Task 5); `dayLabel`, `countWords` (Task 3).

- [ ] **Step 1: Write failing tests** (with `vi.setSystemTime(new Date(2026, 10, 27, 15))`):
  - entries on 27, 26 and 24 Nov → headings `Today`, `Yesterday`, `Tue 24 Nov` in that order.
  - row shows first line, `N words`, and the prompt text only when `promptText` exists and `promptHidden` is false; row links to `/write/<id>`.
  - delete: `Delete` on a row → confirm (`window.confirm` mocked true) → row gone, entry tombstoned; mocked false → row stays.
  - `Export all` triggers a download named `type-something-2026-11-27.json` (spy on `URL.createObjectURL` and the anchor click).
  - `Import` with a valid file → status `Imported 2 entries.` (count = added + updated); with a bad file → `This file isn't a type something backup.`
  - no entries → `Nothing here yet.` with link `Start writing` → `/`.
  - `app.flow.test.tsx`: `/` → `Give me something to type about` → type `three small words` → `Done` → `You wrote 3 words in under a minute.` → `Back to start` → `History` → one row `three small words`.
- [ ] **Step 2: Run** `npm test -- History app.flow` — Expected: FAIL.
- [ ] **Step 3: Implement** with `useLiveQuery(listEntries)`. Header has a `Back` link to `/`. Import uses a hidden `<input type="file" accept="application/json,.json">`.
- [ ] **Step 4: Run** `npm test` (full suite) — Expected: PASS.
- [ ] **Step 5: Commit** `feat: history with delete, export and import`.

### Task 11: Installable app (PWA)

**Files:**
- Create: `public/icon.svg`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/apple-touch-icon.png`
- Modify: `vite.config.ts`, `index.html`

- [ ] **Step 1: Add `vite-plugin-pwa`** with `registerType: 'autoUpdate'`, `workbox.globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}']`, `navigateFallback: '/index.html'`, manifest `{ name: 'type something', short_name: 'type something', start_url: '/', display: 'standalone', theme_color: '#F7F7F7', background_color: '#F7F7F7', icons: [192, 512 PNGs, 512 maskable] }`.
- [ ] **Step 2: Placeholder icons**: `icon.svg` = `#191919` rounded square with `ts` in `#F7F7F7`; generate the PNGs with `npx @vite-pwa/assets-generator --preset minimal-2023 public/icon.svg`. Link `apple-touch-icon.png` in `index.html`.
- [ ] **Step 3: Verify** `npm run build` → `dist/manifest.webmanifest` and `dist/sw.js` exist and `grep -c woff2 dist/sw.js` ≥ 1; `npm run preview`, load once, set devtools offline, reload → app still opens and Start works.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: installable offline app`.
