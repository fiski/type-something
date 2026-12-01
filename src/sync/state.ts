import { useSyncExternalStore } from 'react'

export type SyncStatus = { key: string | null; lastSyncedAt: number | null; failing: boolean }

const KEY = 'ts.syncKey'
const LAST = 'ts.syncLast'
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
  status = null
}
