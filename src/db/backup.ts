import { db, type Entry } from './db'
import { entriesToMarkdown, localDateKey } from '../lib/markdown'
import { markdownBlob } from '../lib/download'
import { listEntries } from './entries'

// `app` is the backup format's id, not the display name: it stays 'type-something' so old and new backups import everywhere.
export type ExportFile = { app: 'type-something'; version: 1; exportedAt: number; entries: Entry[] }

export class ImportError extends Error {
  constructor() {
    super("This file isn't a scribodie backup.")
    this.name = 'ImportError'
  }
}

export function buildExport(entries: Entry[], now: number = Date.now()): ExportFile {
  return { app: 'type-something', version: 1, exportedAt: now, entries: entries.filter((e) => e.deletedAt === undefined) }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const optional = (v: unknown, type: 'string' | 'number') => v === undefined || typeof v === type

function isEntry(v: unknown): v is Entry {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    typeof v.text === 'string' &&
    typeof v.createdAt === 'number' &&
    typeof v.updatedAt === 'number' &&
    typeof v.activeMs === 'number' &&
    (v.mode === 'free' || v.mode === 'prompted') &&
    typeof v.promptHidden === 'boolean' &&
    optional(v.finishedAt, 'number') &&
    optional(v.deletedAt, 'number') &&
    optional(v.editedAt, 'number') &&
    optional(v.promptId, 'string') &&
    optional(v.promptText, 'string')
  )
}

export function parseExport(text: string): ExportFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new ImportError()
  }
  if (
    !isObject(data) ||
    data.app !== 'type-something' ||
    data.version !== 1 ||
    typeof data.exportedAt !== 'number' ||
    !Array.isArray(data.entries) ||
    !data.entries.every(isEntry)
  ) {
    throw new ImportError()
  }
  return data as ExportFile
}

export type Merge = { added: Entry[]; updated: Entry[]; copies: Entry[] }

/**
 * What an import writes. Ids we don't have are added; an older copy of one we have is ignored.
 *
 * A newer copy replaces ours only if it loses nothing: the same text, or ours with more written after it.
 * Otherwise both are kept and the backup's copy comes in as a separate entry, because "newer" is only another
 * device's clock: one that ran ahead would otherwise overwrite text written here, without a word. The same choice
 * the editor makes when two tabs change one entry.
 */
export function mergeEntries(local: Entry[], incoming: Entry[], newId: () => string = () => crypto.randomUUID()): Merge {
  const byId = new Map(local.map((e) => [e.id, e]))
  const liveTexts = new Set(local.filter((e) => e.deletedAt === undefined).map((e) => e.text))
  const result: Merge = { added: [], updated: [], copies: [] }
  for (const e of incoming) {
    const mine = byId.get(e.id)
    if (!mine) result.added.push(e)
    else if (e.updatedAt <= mine.updatedAt) continue
    // A deleted entry has no text here to lose (or only text they chose to delete): the backup brings it back.
    else if (mine.deletedAt !== undefined || e.text.startsWith(mine.text)) result.updated.push(e)
    // Already kept on an earlier import of this file.
    else if (liveTexts.has(e.text)) continue
    else {
      result.copies.push({ ...e, id: newId() })
      liveTexts.add(e.text)
    }
  }
  return result
}

export async function exportAll(now: number = Date.now()): Promise<{ filename: string; blob: Blob }> {
  const file = buildExport(await listEntries(), now)
  return {
    filename: `scribodie-${localDateKey(now)}.json`,
    blob: new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }),
  }
}

/** Everything readable as one Markdown file. Not a backup: Import only reads the JSON. */
export async function exportMarkdown(now: number = Date.now()): Promise<{ filename: string; blob: Blob }> {
  return {
    filename: `scribodie-${localDateKey(now)}.md`,
    blob: markdownBlob(entriesToMarkdown(await listEntries())),
  }
}

export async function importFromText(text: string): Promise<{ added: number; updated: number; keptBoth: number }> {
  const file = parseExport(text)
  return db.transaction('rw', db.entries, async () => {
    const { added, updated, copies } = mergeEntries(await db.entries.toArray(), file.entries)
    await db.entries.bulkPut([...added, ...updated, ...copies])
    return { added: added.length, updated: updated.length, keptBoth: copies.length }
  })
}
