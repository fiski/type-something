import { db, type Entry } from './db'
import { entriesToMarkdown, localDateKey } from '../lib/markdown'
import { markdownBlob } from '../lib/download'
import { listEntries } from './entries'

export type ExportFile = { app: 'type-something'; version: 1; exportedAt: number; entries: Entry[] }

export class ImportError extends Error {
  constructor() {
    super("This file isn't a type something backup.")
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

/** Rows to write: ids we don't have, or copies edited more recently than ours. Same rule sync will use. */
export function mergeEntries(local: Entry[], incoming: Entry[]): Entry[] {
  const byId = new Map(local.map((e) => [e.id, e]))
  return incoming.filter((e) => {
    const mine = byId.get(e.id)
    return !mine || e.updatedAt > mine.updatedAt
  })
}

export async function exportAll(now: number = Date.now()): Promise<{ filename: string; blob: Blob }> {
  const file = buildExport(await listEntries(), now)
  return {
    filename: `type-something-${localDateKey(now)}.json`,
    blob: new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }),
  }
}

/** Everything readable as one Markdown file. Not a backup: Import only reads the JSON. */
export async function exportMarkdown(now: number = Date.now()): Promise<{ filename: string; blob: Blob }> {
  return {
    filename: `type-something-${localDateKey(now)}.md`,
    blob: markdownBlob(entriesToMarkdown(await listEntries())),
  }
}

export async function importFromText(text: string): Promise<{ added: number; updated: number }> {
  const file = parseExport(text)
  return db.transaction('rw', db.entries, async () => {
    const local = await db.entries.toArray()
    const known = new Set(local.map((e) => e.id))
    const rows = mergeEntries(local, file.entries)
    await db.entries.bulkPut(rows)
    const added = rows.filter((e) => !known.has(e.id)).length
    return { added, updated: rows.length - added }
  })
}
