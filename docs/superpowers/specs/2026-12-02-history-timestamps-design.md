# History timestamps: created and last edited

**Why:** the history list shows only the day each piece was started. The user wants to see when each piece was started and when it last changed.

## Approaches

- **Use `updatedAt` (rejected).** It also changes on Done, on undoing a delete, and when a synced copy arrives, where it is set to this device's clock at arrival. Old pieces would show "edited today" just because they synced.
- **A new `editedAt` field (picked).** It is set only when the text changes, and it travels with sync and exports, so both devices show the same time.

## Design

- `Entry.editedAt?: number` is set in `saveEntry` when the row is new or its text differs from the stored text. Every other save keeps the stored value. A prompt change doesn't count as an edit.
- Older entries don't have the field, so they show only their created time until the next edit. There's no backfill.
- Backup import accepts an optional numeric `editedAt`. Sync carries the entry as a whole, so no changes are needed there.
- The history row's meta line reads `14:32 · edited Yesterday, 09:10 · 312 words · prompt`.
  - The created time is only the hour and minute, because the group heading already gives the day.
  - "Edited" appears only when `editedAt - createdAt` is more than an hour. Otherwise every row would repeat the time of its writing session.
- The read page footer gets the same "edited …" note, under the same rule.

**Non-goals:** sorting by last edit, and edit history.
