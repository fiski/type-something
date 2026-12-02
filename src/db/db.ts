import Dexie, { type EntityTable } from 'dexie'

export type EntryMode = 'free' | 'prompted'

export type Entry = {
  id: string // crypto.randomUUID()
  createdAt: number // epoch ms
  updatedAt: number // epoch ms, bumped on every save
  editedAt?: number // epoch ms, last time the text changed; missing on entries from before it was tracked
  finishedAt?: number // last time Done was pressed
  text: string // plain text
  mode: EntryMode
  promptId?: string
  promptText?: string // snapshot, so history survives prompt edits
  promptHidden: boolean
  activeMs: number
  deletedAt?: number // tombstone; deleted entries are hidden, not removed
}

/** Where an entry stood at its last sync: the server's rev, and a fingerprint of the entry as it was then. */
export type SyncState = { id: string; rev: number; fp: string }
/** Small sync values, such as the last rev pulled ('lastRev'). */
export type SyncMeta = { key: string; value: number }

export const db = new Dexie('type-something') as Dexie & {
  entries: EntityTable<Entry, 'id'>
  syncState: EntityTable<SyncState, 'id'>
  syncMeta: EntityTable<SyncMeta, 'key'>
}

db.version(1).stores({
  entries: 'id, updatedAt, createdAt, deletedAt',
})
// Sync keeps its bookkeeping in tables of its own, so Entry, exports and backups stay as they were.
db.version(2).stores({
  syncState: 'id',
  syncMeta: 'key',
})
