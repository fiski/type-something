import type { Entry } from '../db/db'

/**
 * What an entry looks like for sync purposes: everything but updatedAt, which is this device's clock and never
 * travels as a change. Keys are sorted so the same entry always gives the same string. Comparing it with the one
 * stored at the last sync catches every local change (save, delete, undo, import, the 30-day wipe) without those
 * code paths knowing about sync.
 */
export function fingerprint(e: Entry): string {
  const { updatedAt: _updatedAt, ...rest } = e
  const sorted = Object.fromEntries(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  return JSON.stringify(sorted)
}
