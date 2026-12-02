import { getPrompt, newPrompt } from '../prompts/prompts'
import { db, type Entry, type EntryMode } from './db'

/**
 * A new, empty entry. A prompted one starts with the prompt asked for (today's, from the start page), or else a
 * random one, so each "Give me something" is a fresh one. An unknown prompt id falls back to random.
 */
export function newDraft(
  mode: EntryMode,
  now: number = Date.now(),
  id: string = crypto.randomUUID(),
  rng: () => number = Math.random,
  promptId?: string,
): Entry {
  const base = { id, createdAt: now, updatedAt: now, text: '', mode, activeMs: 0 }
  if (mode === 'free') return { ...base, promptHidden: true }
  const prompt = (promptId && getPrompt(promptId)) || newPrompt(undefined, rng)
  return { ...base, promptId: prompt.id, promptText: prompt.text, promptHidden: false }
}

let persistence: Promise<void> | undefined

/**
 * Ask the browser not to evict our data, once per page load. Failures are ignored.
 * Some browsers (Firefox) answer with a permission prompt, so callers ask only when nobody is mid-sentence.
 */
export function requestPersistence(): Promise<void> {
  persistence ??= (async () => {
    try {
      await navigator.storage?.persist?.()
    } catch {
      // Not supported or refused: nothing to do.
    }
  })()
  return persistence
}

/** For tests: forget that persistence was already asked for. */
export function resetPersistenceRequest(): void {
  persistence = undefined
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
    // Only a change to the text counts as an edit: Done, a prompt toggle or a resave leave it where it was.
    const editedAt = !stored || stored.text !== entry.text ? now : stored.editedAt
    await db.entries.put({ ...entry, updatedAt: now, editedAt })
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

/** Tombstones every visible entry. Returns their ids, so the deletion can be undone. */
export async function deleteAllEntries(now: number = Date.now()): Promise<string[]> {
  return db.transaction('rw', db.entries, async () => {
    const ids = (await db.entries.toArray()).filter(isVisible).map((e) => e.id)
    await db.entries.bulkUpdate(ids.map((id) => ({ key: id, changes: { deletedAt: now, updatedAt: now } })))
    return ids
  })
}

/** Undoes a delete: the entries come back as they were. Ids that aren't deleted are left alone. */
export async function restoreEntries(ids: string[], now: number = Date.now()): Promise<void> {
  await db.transaction('rw', db.entries, async () => {
    const deleted = (await db.entries.bulkGet(ids)).filter((e) => e !== undefined && e.deletedAt !== undefined)
    // Dexie removes a property set to undefined, so the tombstone goes.
    await db.entries.bulkUpdate(deleted.map((e) => ({ key: e!.id, changes: { deletedAt: undefined, updatedAt: now } })))
  })
}

/** How long a deleted entry's text is kept, so the delete can be undone, before it is wiped. */
export const PURGE_AFTER_MS = 30 * 24 * 60 * 60 * 1000

/**
 * Wipes the text of entries deleted more than PURGE_AFTER_MS ago. The tombstone stays (id, dates, prompt), so a
 * later sync can still tell other devices it was deleted. updatedAt is left alone: nothing anyone sees has changed.
 * Returns how many were wiped.
 */
export async function purgeDeleted(now: number = Date.now()): Promise<number> {
  return db.transaction('rw', db.entries, async () => {
    const old = await db.entries
      .where('deletedAt')
      .below(now - PURGE_AFTER_MS)
      .filter((e) => e.text !== '')
      .toArray()
    await db.entries.bulkUpdate(old.map((e) => ({ key: e.id, changes: { text: '' } })))
    return old.length
  })
}

/** True when there is any writing worth keeping. */
export async function hasWriting(): Promise<boolean> {
  return (await db.entries.filter(isVisible).first()) !== undefined
}

/** Whether something has been written to this prompt since the given time (today's start, for the start page). */
export async function wroteToPromptSince(promptId: string, since: number): Promise<boolean> {
  const found = await db.entries
    .where('createdAt')
    .aboveOrEqual(since)
    .filter((e) => isVisible(e) && e.promptId === promptId)
    .first()
  return found !== undefined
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
