# type-something — design

Date: 2026-11-27
Status: approved 2026-11-27

## Intent

A calm, distraction-free place to write, inspired by iA Writer. The point is
not the quality of what gets written: someone opens it, types, and leaves with
the feeling of having written something. It is 100% about typing.

It can hand you something to write about (a question, a theme, a thought), or
stay out of your way entirely. Everything you write is kept, with no sign-up.

## Goals

- Start writing within a second of opening the app.
- Two ways in, same canvas: **"Just type something"** and **"Give me something
  to type about"**.
- A hand-written list of prompts: a prompt of the day, a new one on demand, a
  similar one on demand, and a way to browse them.
- A quiet "Done" moment that acknowledges what you wrote.
- History of everything written, kept across visits with no account.
- Data model ready for phone/desktop sync later.

## Non-goals (v1)

- Accounts, sign-up, login.
- Sync between devices (planned later, see "Future: sync").
- Hosting/deployment. v1 runs locally (`npm run dev`).
- AI-generated prompts. Prompts are a hand-written list.
- Rich text, Markdown rendering, formatting toolbars.
- Final visual design: the owner is designing in Figma; v1 ships a minimal,
  token-driven look that the Figma design will replace.

## Anti-goals (failure even if it works)

- Losing someone's writing.
- Anything that makes writing feel like an obligation: streaks, goals,
  badges, "you missed a day", notifications.
- Chrome competing with the text: busy toolbars, sidebars open while typing,
  pop-ups mid-sentence.
- A sign-up wall, or anything that nags for one.

## Constraints

- Colors: background `#F7F7F7`, text `#191919`.
- Fonts: iA Writer Mono, Duo, Quattro, already in `fonts/` with `fonts/fonts.css`
  (SIL OFL; keep the license files with them).
- Browser storage is per browser, per device. Safari may evict site data after
  ~7 days without a visit unless the site is installed to the home screen.
- Must work at phone width with an on-screen keyboard, and on desktop.

## Approaches considered

1. **Vite + React + TypeScript + Tailwind, IndexedDB via Dexie, installable PWA.
   Sync added later with Supabase.** — **Chosen.** Lightest thing that fits "just
   type"; no server needed for v1; matches the owner's existing projects
   (svenskdatabas, ambitiondo use Vite + React + TS; Supabase is already
   familiar). Cost: sync logic is ours to write later, but it stays simple
   because entries are independent documents.
2. **Same in Next.js.** Rejected: server-first framework with nothing for the
   server to do in this app.
3. **Local-first sync library from day one (Jazz, InstantDB, TinyBase).**
   Rejected: commits to a library's data model and often its hosted service or
   accounts, for a feature that has been deferred.

## Decided by the owner

- Hand-written prompt list (no AI) for now.
- Stack: approach 1.
- Start screen offers "Just type something" / "Give me something to type
  about"; both open the same canvas; the prompt is hidden by default for the
  first, shown for the second.
- Prompts can be hidden, replaced with a new one, or swapped for a similar one.
- History of written text is viewable.
- Reopening with an unfinished entry: Start screen plus a "Continue" link
  (option B).
- End of a session: a "Done" moment (option B) that says what you wrote and
  that you can always come back and type more. No streaks.
- Background `#F7F7F7`, text `#191919`, iA fonts.

## Product design

### Screens

```
/            Start          two choices + link to History
/write/:id   Canvas         the writing surface
/history     History        all entries, newest first
```

**Start (`/`)**

```
            type something

      [ Just type something ]
      [ Give me something to type about ]

                 History
```

Choosing either creates a new entry and opens the canvas. Shown each time a new
entry is started. (Owner's call.)

The app always opens on Start. If the most recently updated entry has no
`finishedAt` (and isn't tombstoned), Start also shows a one-tap link:
`Continue: "<first line, truncated>"`, which opens that entry with the cursor
at the end. (Owner's call: option B.) The PWA start URL is `/`.

**Canvas (`/write/:id`)**

```
  Today: What did you notice on the way here?     hide · new · similar · browse
  ───────────────────────────────────────────────────────────────────────────
  |  the text goes here, one centered column, ~66ch wide

                                                                   Done
```

- A full-height plain-text area, auto-focused, centered column of roughly 66
  characters. (Builder's call on exact measure; Figma will refine.)
- Prompt line above the text in a muted tone. Controls:
  - **hide/show** toggles the prompt's visibility (the prompt stays attached).
  - **something else** (refresh icon): a random prompt, different from the
    current one.
  - **similar**: a random prompt from the same category, different from the
    current one.
  - **browse**: opens a panel listing all prompts grouped by category; picking
    one sets it. (My call: the owner asked for the list of prompts to be
    visible to the user.)
- In "Just type something" mode the prompt starts hidden; "show" reveals the
  prompt of the day, after which new/similar/browse work the same.
- Changing the prompt after typing is allowed; the entry keeps the last prompt
  chosen.
- While typing, controls fade to near-invisible and return on mouse move,
  pause (~1.5 s) or focus out. (My call, iA-style.)
- Larger than a phone (40rem and up), following iA Writer's desktop app
  (owner's call): the controls leave the text column for one quiet bar along
  the window's top edge (fonts on the left; prompt controls and Done on the
  right). The column holds only the prompt and the text. With a mouse, the
  bar disappears completely while typing and comes back only on mouse move
  or focus out, not on a pause.
- **Done** button, also `Cmd/Ctrl+Enter`. (My call on the shortcut.)

**Done moment**

```
            You wrote 312 words in 9 minutes.

     It's saved. You can always come back and type more.

            [ Keep typing ]      [ Back to start ]
```

- Counts cover **this session** (since the canvas was opened): words added
  (current count minus the count on opening, floored at 0) and active writing
  time (see "Active time"). New entry: "You wrote 312 words in 9 minutes."
  Reopened entry: "You added 45 words in 3 minutes. 357 words in total."
  If under a minute: "in under a minute". Singular forms: "1 word",
  "1 minute". (My call.)
- **Keep typing** returns to the same entry with the cursor at the end.
- **Back to start** goes to `/`.
- Copy is a starting point; the owner may rewrite it.
- Pressing Done on an empty entry: no Done screen; discard the entry and go to
  `/`. (My call.)

**History (`/history`)**

- Entries newest first, grouped under date headings ("Today", "Yesterday",
  then e.g. "Mon 24 Nov").
- Each row: first line of text (truncated), word count, and the prompt text if
  the entry had one.
- Clicking a row opens it on the canvas to reread or keep writing.
- Delete an entry, with a confirm. (My call.)
- "Export all" downloads every entry as one JSON file, and "Import" reads such
  a file back in. (My call: until sync exists this is the only backup against
  browser data loss, and a backup you can't restore isn't one.)
  - File format: `{ "app": "type-something", "version": 1, "exportedAt": <ms>,
    "entries": Entry[] }`.
  - Import merges by `id`: an imported entry replaces the local one only if its
    `updatedAt` is higher; unknown ids are added. This is the same merge rule
    sync will use, so write it once as a pure function and reuse it later.
- Empty state: one line inviting them to start, linking to `/`.

### Saving

- Autosave on every change, debounced ~400 ms, plus immediate flush on
  `blur`, `visibilitychange` (hidden) and `pagehide`. No save button, no
  "saved" indicator that flickers. (My call.)
- An entry is only persisted once it has at least one non-whitespace
  character; entries that end empty are deleted. No empty rows in history.
- On first save, call `navigator.storage.persist()` to ask the browser not to
  evict data. Ignore the result.

### Active time

Sum of gaps between consecutive edits, ignoring any gap over 60 s; plus a
fixed allowance for the first keystroke. Accumulated per entry in `activeMs`;
the Done screen shows the amount added since the canvas was opened.

### Edge cases settled

- An already-saved entry that is emptied gets its tombstone when the canvas
  is left, not mid-edit (so select-all + retype doesn't delete it).
- Two tabs on the same entry: last write wins by `updatedAt`. No locking.
- On phones the Done button must stay reachable above the on-screen keyboard.

### Prompt of the day

Deterministic per local calendar date: hash the `YYYY-MM-DD` string, mod the
number of prompts. Same all day on that device; changes at local midnight.

### Fonts and look

- Tokens as CSS variables (Tailwind theme reads them): `--bg #F7F7F7`,
  `--fg #191919`, `--muted` (builder's call, e.g. `#191919` at ~45%),
  `--font-text`.
- Default writing font: iA Writer Duo. A small font switch on the canvas
  (Mono / Duo / Quattro), remembered in `localStorage`. (My call: the owner
  added all three; iA Writer offers the same switch.)
- No dark mode in v1 (Figma will decide).

## Data

### Prompts

`src/prompts/prompts.json`, hand-written, edited by the owner over time:

```json
[
  { "id": "notice-on-the-way", "category": "observation", "text": "What did you notice on the way here?" }
]
```

- `id` is a stable slug; never reuse or rename one (entries reference it).
- Starting set: ~100 prompts in English across ~6 categories (e.g. question,
  memory, observation, imagine, gratitude, opinion). Written by the builder as
  a placeholder the owner will edit. (My call.)

### Entries (IndexedDB via Dexie, database `type-something`)

```ts
type Entry = {
  id: string            // crypto.randomUUID()
  createdAt: number     // epoch ms
  updatedAt: number     // epoch ms, bumped on every save
  finishedAt?: number   // last time Done was pressed
  text: string          // plain text
  mode: 'free' | 'prompted'
  promptId?: string
  promptText?: string   // snapshot, so history survives prompt edits
  promptHidden: boolean
  activeMs: number
  deletedAt?: number    // tombstone; deleted entries are hidden, not removed
}
```

Indexes: `id` (primary), `updatedAt`, `createdAt`, `deletedAt`.

Tombstones instead of hard deletes, UUIDs and `updatedAt` on every row exist so
sync can be added later without migrating data. "Export all" excludes
tombstoned entries. Discarded empty entries (never persisted) need no
tombstone.

### Preferences (`localStorage`)

`font` only. Wrapped in try/catch; defaults apply if unavailable.

## Installable app (PWA)

`vite-plugin-pwa`: manifest (name "type something", `#F7F7F7` theme and
background), service worker that precaches the app and fonts so it opens
offline. Icons: placeholder until Figma provides them.

## Future: sync (not built in v1)

Supabase table mirroring `Entry` plus `ownerId`. Anonymous Supabase session on
first device; a second device joins by entering a short pairing code shown on
the first. Merge rule: per entry, highest `updatedAt` wins; tombstones
propagate deletes. Nothing in v1 should block this.

## Testing

- Vitest for logic: prompt of the day, new/similar selection (never returns
  the current prompt; similar stays in category), active-time accumulation,
  word count, entry persistence rules (empty discarded, tombstones excluded).
- React Testing Library for the start → canvas → Done → history flow, with
  `fake-indexeddb`.

## Left to the builder

Project layout, component breakdown, routing library (React Router is in the
owner's other projects), exact spacing/sizes, word-count rule details (split on
whitespace is fine), placeholder icon, and the wording of the starting prompts.
