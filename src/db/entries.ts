import { newPrompt } from '../prompts/prompts'
import { db, type Entry, type EntryMode } from './db'

/** A new, empty entry. A prompted one starts with a random prompt, so each "Give me something" is a fresh one. */
export function newDraft(
  mode: EntryMode,
  now: number = Date.now(),
  id: string = crypto.randomUUID(),
  rng: () => number = Math.random,
): Entry {
  const base = { id, createdAt: now, updatedAt: now, text: '', mode, activeMs: 0 }
  if (mode === 'free') return { ...base, promptHidden: true }
  const prompt = newPrompt(undefined, rng)
  return { ...base, promptId: prompt.id, promptText: prompt.text, promptHidden: false }
}

/** Ask the browser not to evict our data. Failures are ignored. */
export async function requestPersistence(): Promise<void> {
  try {
    await navigator.storage?.persist?.()
  } catch {
    // Not supported or refused: nothing to do.
  }
}

export type SaveResult = 'saved' | 'skipped' | 'conflict'

/**
 * Blank entries are only skipped while they have never been saved.
 * `baseUpdatedAt` is the row version the caller last saw (null = it expects no row yet).
 * If the stored row is newer, nothing is written and 'conflict' is returned.
 */
export async function saveEntry(entry: Entry, now: number = Date.now(), baseUpdatedAt?: number | null): Promise<SaveResult> {
  return db.transaction('rw', db.entries, async () => {
    const stored = await db.entries.get(entry.id)
    if (baseUpdatedAt !== undefined && stored && (baseUpdatedAt === null || stored.updatedAt > baseUpdatedAt)) {
      return 'conflict'
    }
    if (entry.text.trim() === '' && !stored) return 'skipped'
    await db.entries.put({ ...entry, updatedAt: now })
    return 'saved'
  })
}

/** Not deleted and not blank: blank rows are emptied entries waiting to be discarded. */
const isVisible = (e: Entry) => e.deletedAt === undefined && e.text.trim() !== ''

export function getEntry(id: string): Promise<Entry | undefined> {
  return db.entries.get(id)
}

export async function listEntries(): Promise<Entry[]> {
  const all = await db.entries.orderBy('createdAt').reverse().toArray()
  return all.filter(isVisible)
}

export async function deleteEntry(id: string, now: number = Date.now()): Promise<void> {
  await db.entries.update(id, { deletedAt: now, updatedAt: now })
}

/** Tombstones every visible entry. Returns how many were deleted. */
export async function deleteAllEntries(now: number = Date.now()): Promise<number> {
  return db.transaction('rw', db.entries, async () => {
    const ids = (await db.entries.toArray()).filter(isVisible).map((e) => e.id)
    await db.entries.bulkUpdate(ids.map((id) => ({ key: id, changes: { deletedAt: now, updatedAt: now } })))
    return ids.length
  })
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
    .filter(isVisible)
    .first()
  return latest && latest.finishedAt === undefined ? latest : undefined
}
