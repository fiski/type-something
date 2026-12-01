# Improvements

Ideas from a review of the app on 2026-11-30, roughly in order of how much they matter.

**Order from here (decided 2026-11-30):** 6, 7, 8, 9, then 5 (search) last. Search was pulled forward on 2026-12-01. Sync comes after the list.

## Protecting people's writing

- [x] **1. Undo instead of "This can't be undone."** Deleting only marks an entry as deleted, so the confirm
      dialogs were wrong as well as extra friction. Deleting one entry now shows an Undo bar; Delete all still asks
      first (a stray click shouldn't wipe everything) and can be undone too.
- [x] **2. Deleted text is wiped after 30 days.** Deleted entries used to stay readable in browser storage forever.
      On every app load, entries deleted more than 30 days ago have their text blanked. The rest of the record
      (id, dates, prompt) is kept so a later sync can still tell other devices it was deleted.
- [x] **3. Ask the browser to keep the data sooner.** Persistent storage was only requested after Done, so someone
      who always closed the tab never got it, and Safari can clear site data after about 7 days unvisited. It is now
      also requested when leaving the write page after a save, and on the start page when there is writing kept.
      Never on a save while typing: Firefox answers with a permission prompt.

## History page

- [x] **4. A read-only view of an entry.** Every entry opened in the editor, so rereading risked a stray keystroke.
      History now opens `/read/:id`: the prompt (if shown), the whole text, word count and when it was written,
      with Back and Edit.
- [x] **5. Search.** A box at the top of History filters by a plain case-insensitive substring of the text or
      the visible prompt (never a hidden one). When the match is below the first line, the row shows it in context.
      Escape clears it.
- [x] **6. Export as Markdown** as well as JSON. History has Export JSON (the backup Import reads) and Export
      Markdown (every entry in one file, oldest first, dated headings). The read view's Download saves one entry
      as its own `.md`. A hidden prompt stays out of both, as on the read view.

## Smaller polish

- [x] **7. Prompt of the day on the start screen.** In the spec's goals, but only reachable from the prompt menu.
      The start page now shows "Today: <prompt>", small and muted above Continue and History; it opens a prompted
      entry with that prompt. Once something is written to it that day, the line goes.
- [x] **8. Optional word count while writing**, faint and fading with the other controls, so it doesn't become a goal.
      Off by default. Aa has a "Show word count" switch; when on, "N words" sits in the controls bar (beside
      History on a phone, before the prompt controls on a desktop) and fades with them while typing.
- [x] **9. Import can overwrite newer edits.** Merge kept whichever copy had the later `updatedAt`, so a backup
      from a device whose clock ran ahead won without warning. Now a newer copy replaces ours only if it loses
      nothing (the same text, or ours with more written after it). Otherwise both are kept, the backup's as a separate
      entry, and the import message says so. Importing the same file again adds nothing. Sync still needs its own
      rule: this one can't tell "they edited it there" from "the clock was wrong".

## Bigger, already planned

- [x] **Sync between phone and desktop.** See `docs/superpowers/specs/2026-12-01-sync-design.md`. Pair devices from
      History → Sync (setup word once, then a 6-character code). Changes go up when leaving the page and come down
      when it opens again. When both devices changed an entry, nothing is lost: both versions are kept.
