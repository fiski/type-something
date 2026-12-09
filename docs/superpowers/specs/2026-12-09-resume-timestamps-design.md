# Resume timestamps: a time line when you come back to an entry

**Why:** people add to one entry several times during a day. Later they want to see when each part was written. A time added after the fact can only show when it was added, so the time has to be written down when a new part is started.

## Approaches

- **A manual "time" button or shortcut at the cursor.** Simple and in your control, but you have to remember to press it.
- **Automatic: a time line when you resume after a gap (picked).** You don't have to think about it. It is plain text in the entry, so sync, export, search and the read page work without changes.
- **Invisible per-paragraph times shown in the read view's margin (rejected).** Needs a new data model, ranges that drift as you edit, and new sync merge rules. Too much for a minimalist app.

## Design

- **When it fires:** on the first character typed into an existing entry when
  - the last text change (`editedAt`) was at least **1 hour** ago, and
  - the cursor is at the **end** of the text, and
  - the entry already has text.

  It never fires on a new entry, on mid-text edits such as fixing a typo, or a second time in the same sitting, because once you type, `editedAt` is fresh.
- **What it inserts:** a blank line, then `— 14:32`, then a blank line, then whatever you typed. If the day differs from the day of the text it follows, the line gives the day as well, for example `— Wed 10 Dec, 08:15`, using the formatting already in `src/lib/dates.ts`.
- **Entries from before `editedAt` was tracked** fall back to `updatedAt` for the gap check.
- It's ordinary text: you can edit or delete it, and it syncs and exports like the rest.
- **Undo:** Ctrl/Cmd+Z right after the insert should remove the stamp. The builder should insert it so the browser's undo stack keeps working where possible, and say plainly if it can't.

**Non-goals:** a manual stamp button (it can be added later if it's missed), a setting to turn this off, and any styling of the time line in the editor or read view.

**Left to the builder:** where the gap check lives (a small pure helper in `src/lib` with tests), and how to get the insert into the textarea.
