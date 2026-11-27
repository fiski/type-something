import Dexie, { type EntityTable } from 'dexie'

export type EntryMode = 'free' | 'prompted'

export type Entry = {
  id: string // crypto.randomUUID()
  createdAt: number // epoch ms
  updatedAt: number // epoch ms, bumped on every save
  finishedAt?: number // last time Done was pressed
  text: string // plain text
  mode: EntryMode
  promptId?: string
  promptText?: string // snapshot, so history survives prompt edits
  promptHidden: boolean
  activeMs: number
  deletedAt?: number // tombstone; deleted entries are hidden, not removed
}

export const db = new Dexie('type-something') as Dexie & { entries: EntityTable<Entry, 'id'> }

db.version(1).stores({
  entries: 'id, updatedAt, createdAt, deletedAt',
})
