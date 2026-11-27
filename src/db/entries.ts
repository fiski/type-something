import { promptOfTheDay } from '../prompts/prompts'
import { db, type Entry, type EntryMode } from './db'

export function newDraft(mode: EntryMode, now: number = Date.now(), id: string = crypto.randomUUID()): Entry {
  const base = { id, createdAt: now, updatedAt: now, text: '', mode, activeMs: 0 }
  if (mode === 'free') return { ...base, promptHidden: true }
  const prompt = promptOfTheDay(new Date(now))
  return { ...base, promptId: prompt.id, promptText: prompt.text, promptHidden: false }
}

let persistenceRequested = false

/** Ask the browser not to evict our data. Once per page load; failures are ignored. */
export async function requestPersistence(): Promise<void> {
  if (persistenceRequested) return
  persistenceRequested = true
  try {
    await navigator.storage?.persist?.()
  } catch {
    // Not supported or refused: nothing to do.
  }
}

/** Blank entries are only skipped while they have never been saved. */
export async function saveEntry(entry: Entry, now: number = Date.now()): Promise<'saved' | 'skipped'> {
  const result = await db.transaction('rw', db.entries, async () => {
    if (entry.text.trim() === '' && !(await db.entries.get(entry.id))) return 'skipped' as const
    await db.entries.put({ ...entry, updatedAt: now })
    return 'saved' as const
  })
  if (result === 'saved') void requestPersistence()
  return result
}

export function getEntry(id: string): Promise<Entry | undefined> {
  return db.entries.get(id)
}

export async function listEntries(): Promise<Entry[]> {
  const all = await db.entries.orderBy('createdAt').reverse().toArray()
  return all.filter((e) => e.deletedAt === undefined)
}

export async function deleteEntry(id: string, now: number = Date.now()): Promise<void> {
  await db.entries.update(id, { deletedAt: now, updatedAt: now })
}

export async function discardIfEmpty(id: string, now: number = Date.now()): Promise<void> {
  await db.transaction('rw', db.entries, async () => {
    const entry = await db.entries.get(id)
    if (entry && entry.deletedAt === undefined && entry.text.trim() === '') {
      await db.entries.update(id, { deletedAt: now, updatedAt: now })
    }
  })
}

export async function markFinished(id: string, now: number = Date.now()): Promise<void> {
  await db.entries.update(id, { finishedAt: now, updatedAt: now })
}

export async function latestUnfinished(): Promise<Entry | undefined> {
  const latest = await db.entries
    .orderBy('updatedAt')
    .reverse()
    .filter((e) => e.deletedAt === undefined)
    .first()
  return latest && latest.finishedAt === undefined ? latest : undefined
}
