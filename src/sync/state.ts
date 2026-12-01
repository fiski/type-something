import { useSyncExternalStore } from 'react'

export type SyncStatus = { key: string | null; lastSyncedAt: number | null; failing: boolean }

const KEY = 'ts.syncKey'
const LAST = 'ts.syncLast'
const LEFT = 'ts.syncLeft'
const NONE: SyncStatus = { key: null, lastSyncedAt: null, failing: false }

// One shared value, like the prefs: every reader sees the same key and status.
let status: SyncStatus | null = null
const listeners = new Set<() => void>()

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStored(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Storage unavailable: the value lasts for this page only.
  }
}

export function getSyncStatus(): SyncStatus {
  if (!status) {
    const last = Number(readStored(LAST))
    status = { key: readStored(KEY) || null, lastSyncedAt: last > 0 ? last : null, failing: false }
  }
  return status
}

function setStatus(next: SyncStatus): void {
  status = next
  listeners.forEach((listener) => listener())
}

export function getSyncKey(): string | null {
  return getSyncStatus().key
}

/** Stores the key (null forgets it, along with when this device last synced). */
export function setSyncKey(key: string | null): void {
  // What a leave push sent belongs to the old space.
  if (key !== getSyncStatus().key) writeStored(LEFT, null)
  writeStored(KEY, key)
  if (key === null) writeStored(LAST, null)
  setStatus(key === null ? NONE : { ...getSyncStatus(), key })
}

/** A round went through. */
export function markSynced(now: number = Date.now()): void {
  writeStored(LAST, String(now))
  setStatus({ ...getSyncStatus(), lastSyncedAt: now, failing: false })
}

/** A round could not reach the server, or the server said no. It is tried again at the next trigger. */
export function markFailing(): void {
  if (!getSyncStatus().failing) setStatus({ ...getSyncStatus(), failing: true })
}

type LeftBehind = Record<string, string[]>

function readLeft(): LeftBehind {
  try {
    const parsed: unknown = JSON.parse(readStored(LEFT) ?? '{}')
    return typeof parsed === 'object' && parsed !== null ? (parsed as LeftBehind) : {}
  } catch {
    return {}
  }
}

function writeLeft(left: LeftBehind): void {
  writeStored(LEFT, Object.keys(left).length > 0 ? JSON.stringify(left) : null)
}

/**
 * Remembers, before a leave push goes out, the fingerprint of each entry it sends. The page may be gone before the
 * answer comes back, so this is how a later round knows that copy on the server is this device's own.
 */
export function rememberLeavePush(sent: { id: string; fp: string }[]): void {
  const left = readLeft()
  for (const { id, fp } of sent) left[id] = [...(left[id] ?? []).filter((f) => f !== fp), fp]
  writeLeft(left)
}

/** Fingerprints of what leave pushes sent for this entry and nothing has recorded yet. */
export function leavePushFingerprints(id: string): string[] {
  return readLeft()[id] ?? []
}

/** Done with what leave pushes sent for this entry: one fingerprint, or all of them. */
export function forgetLeavePush(id: string, fp?: string): void {
  const left = readLeft()
  if (!left[id]) return
  const rest = fp === undefined ? [] : left[id].filter((f) => f !== fp)
  if (rest.length > 0) left[id] = rest
  else delete left[id]
  writeLeft(left)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, getSyncStatus, () => NONE)
}

export function resetSyncForTests(): void {
  writeStored(KEY, null)
  writeStored(LAST, null)
  writeStored(LEFT, null)
  status = null
}
