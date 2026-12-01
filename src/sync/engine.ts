import { liveQuery } from 'dexie'
import { db, type Entry, type SyncState } from '../db/db'
import * as api from './api'
import { fingerprint } from './fingerprint'
import { resolve } from './resolve'
import {
  forgetLeavePush,
  getSyncKey,
  leavePushFingerprints,
  markFailing,
  markSynced,
  rememberLeavePush,
  setSyncKey,
} from './state'

/** A leave push must fit the browser's keepalive budget (64 KB for everything in flight), with room to spare. */
const LEAVE_LIMIT_BYTES = 60 * 1024
/** How long after the last save a quiet page sends, so a phone left open on a page still syncs. */
const QUIET_MS = 30_000
/** Coming back to the page fires several events at once; they share one round. */
const RETURN_DEBOUNCE_MS = 250

/**
 * Whether an entry has changes the server hasn't got: it was never synced, or it changed since (its fingerprint
 * differs). Never-synced tombstones count too. For an id the server has never seen, it just stores the tombstone.
 * If a leave push already sent the entry without recording it, the server answers with a conflict, which
 * applyRemote recognises as this device's own copy.
 */
function isUnsynced(entry: Entry, state: SyncState | undefined): boolean {
  return !state || fingerprint(entry) !== state.fp
}

/** The entry as it was before it was deleted (for a live entry, itself). */
function undeleted(entry: Entry): Entry {
  const { deletedAt: _deletedAt, ...rest } = entry
  return rest
}

/** The remote copy replaces the local one. updatedAt is set from this device's clock, so an open editor sees it as newer. */
async function takeRemote(remote: Entry, rev: number): Promise<void> {
  await db.entries.put({ ...remote, updatedAt: Date.now() })
  await db.syncState.put({ id: remote.id, rev, fp: fingerprint(remote) })
}

/**
 * Applies one server copy (pulled, or handed back by a conflicting push). Runs inside a transaction over entries and
 * syncState, so an editor save cannot land between reading the local row and deciding what to do with it.
 * Never drops text: when the local row has unsent changes, `resolve` decides, and its only overwrite is of text the
 * remote already contains. Adds the id of every local row written to `changed`, and notes where this device's text
 * went when both are kept.
 */
async function applyRemote(remote: Entry, rev: number, changed: Changed): Promise<void> {
  const state = await db.syncState.get(remote.id)
  // Our own push coming back, or something older than what we have.
  if (state && state.rev >= rev) return
  const local = await db.entries.get(remote.id)
  if (local && fingerprint(local) === fingerprint(remote)) {
    // Same content (typically this device's own leave push coming back): just record it. Rewriting the row would
    // bump updatedAt and make an open editor think someone else changed it.
    await db.syncState.put({ id: remote.id, rev, fp: fingerprint(remote) })
    forgetLeavePush(remote.id)
    return
  }
  const remoteFp = fingerprint(remote)
  if (local && leavePushFingerprints(remote.id).includes(remoteFp)) {
    // A leave push from this device whose answer never came back (the page was gone, or the next round failed).
    // It is not another device's edit: build on it, and whatever changed here since goes out with baseRev rev.
    // Taken for someone else's, resolve would fork a middle edit or undo a trailing deletion.
    await db.syncState.put({ id: remote.id, rev, fp: remoteFp })
    forgetLeavePush(remote.id)
    return
  }
  if (local && local.deletedAt !== undefined && remote.deletedAt === undefined && isUnsynced(local, state)
    && fingerprint(undeleted(local)) === fingerprint(remote)) {
    // This device deleted the entry and hasn't sent that yet, and the server holds exactly what it deleted, with no
    // edit since: the delete loses no text, so it stands and goes out next round. (resolve alone would bring the entry
    // back, since it can't tell this from an edit.) A tombstone that is already synced takes the remote copy below:
    // there the live copy is another device's undo, which must win.
    await db.syncState.put({ id: remote.id, rev, fp: state?.fp ?? '' })
    return
  }
  if (!local || !isUnsynced(local, state)) {
    await takeRemote(remote, rev)
    changed.ids.add(remote.id)
    return
  }
  const resolution = resolve(local, remote)
  if (resolution.kind === 'take-remote') {
    await takeRemote(remote, rev)
    changed.ids.add(remote.id)
  } else if (resolution.kind === 'keep-local') {
    // Build on the server's rev, but keep the old fingerprint so the local copy is still sent (with baseRev rev).
    await db.syncState.put({ id: remote.id, rev, fp: state?.fp ?? '' })
  } else {
    // The server's copy takes the id; this device's text carries on as a new entry, sent as new next time.
    await takeRemote(remote, rev)
    await db.entries.put({ ...resolution.copy, updatedAt: Date.now() })
    changed.ids.add(remote.id)
    changed.ids.add(resolution.copy.id)
    // An editor open on this id follows the text to its new one, rather than showing the other device's.
    changed.moved[remote.id] = resolution.copy.id
  }
}

/** What a round wrote locally: every id it changed, and where keep-both moved this device's text (old id → new). */
type Changed = { ids: Set<string>; moved: Record<string, string> }

/** Entries the server hasn't got, most recently changed first (what matters most if only some can go). */
async function unsyncedChanges(): Promise<api.Change[]> {
  return db.transaction('r', db.entries, db.syncState, async () => {
    const [entries, states] = await Promise.all([db.entries.toArray(), db.syncState.toArray()])
    const byId = new Map(states.map((s) => [s.id, s]))
    return entries
      .filter((e) => isUnsynced(e, byId.get(e.id)))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((data) => ({ data, baseRev: byId.get(data.id)?.rev ?? null }))
  })
}

/** Thrown when the key changed mid-round (joined or left a space): the rest of the round is for the old space. */
class KeyChanged extends Error {}

function ensureKey(key: string): void {
  if (getSyncKey() !== key) throw new KeyChanged()
}

async function pullAll(key: string, changed: Changed): Promise<void> {
  let since = (await db.syncMeta.get('lastRev'))?.value ?? 0
  for (;;) {
    const page = await api.pull(key, since)
    ensureKey(key)
    // A page and the rev it reaches are saved together, so an interrupted round resumes where it stopped.
    await db.transaction('rw', db.entries, db.syncState, db.syncMeta, async () => {
      for (const { rev, data } of page.entries) await applyRemote(data, rev, changed)
      await db.syncMeta.put({ key: 'lastRev', value: page.latestRev })
    })
    // Guard against a server that says "more" without moving forward.
    if (!page.more || page.latestRev <= since) return
    since = page.latestRev
  }
}

async function pushAll(key: string, changed: Changed): Promise<void> {
  const pending = await unsyncedChanges()
  for (let i = 0; i < pending.length; i += api.PUSH_LIMIT) {
    const chunk = pending.slice(i, i + api.PUSH_LIMIT)
    const results = await api.push(key, chunk)
    ensureKey(key)
    const sent = new Map(chunk.map((c) => [c.data.id, c.data]))
    await db.transaction('rw', db.entries, db.syncState, async () => {
      for (const result of results) {
        const data = sent.get(result.id)
        if (!data) continue
        if (result.status === 'ok') {
          // The fingerprint of what was sent, not of the row now: if it changed while the request was out, it
          // still differs and goes next round.
          const state = await db.syncState.get(result.id)
          if (!state || state.rev < result.rev) {
            await db.syncState.put({ id: result.id, rev: result.rev, fp: fingerprint(data) })
          }
          // The server moved past anything a leave push sent for it: such a push either landed before (and this
          // would have conflicted) or answers with a conflict.
          forgetLeavePush(result.id)
        } else if (result.data) {
          // Someone else got there first. Settle it like a pulled copy; whatever is left to send goes next round.
          await applyRemote(result.data, result.rev, changed)
        }
      }
    })
  }
}

/** One round: pull everything new, then push everything unsynced. Failures wait for the next trigger. */
async function round(): Promise<void> {
  const key = getSyncKey()
  if (!key) return
  const changed: Changed = { ids: new Set(), moved: {} }
  try {
    await pullAll(key, changed)
    await pushAll(key, changed)
    markSynced()
  } catch (error) {
    if (!(error instanceof KeyChanged) && getSyncKey() === key) markFailing()
  }
  if (changed.ids.size > 0) {
    window.dispatchEvent(new CustomEvent('ts:synced', { detail: { ids: [...changed.ids], moved: changed.moved } }))
  }
}

let running: Promise<void> | null = null
let queued: Promise<void> | null = null

/**
 * Runs a round. Only one runs at a time: a call during a round queues one more (calls after that share it), since
 * a round that starts after the current one ends sees everything they would have.
 */
export function syncNow(): Promise<void> {
  if (!running) {
    running = round().finally(() => {
      running = null
    })
    return running
  }
  const next = () => {
    queued = null
    return syncNow()
  }
  // Runs after the current round whether it succeeded or not, so one bad round can't wedge the queue.
  queued ??= running.then(next, next)
  return queued
}

/** Resolves once no round is running or queued. */
async function idle(): Promise<void> {
  while (running || queued) await (queued ?? running)?.catch(() => {})
}

/** What leave pushes still out are carrying (id and fingerprint), and their size: they share one keepalive budget. */
const leaving = new Set<string>()
let leavingBytes = 0
const leaveKey = (id: string, fp: string) => `${id}\n${fp}`

/**
 * Sends what it can as the page goes away. keepalive lets the request outlive the page, within a small budget, so it
 * sends as many unsynced entries as fit. Before it goes, the fingerprint of each entry is stored, so a later round
 * that pulls one of them back knows it as this device's own; if the answer arrives, it is recorded like a round's.
 * A second trigger (hidden, then pagehide) sends only what the pushes still out aren't carrying, such as words saved
 * in between, within what is left of the budget.
 */
export function pushOnLeave(): void {
  const key = getSyncKey()
  if (!key) return
  // Read one task later: the editor's own leave listener (added after ours) starts its save in a microtask, and its
  // write transaction must exist before our read for the read to see the last words.
  setTimeout(() => void leavePush(key), 0)
}

async function leavePush(key: string): Promise<void> {
  const changes: api.Change[] = []
  const sent: { id: string; fp: string }[] = []
  let bytes = 0
  try {
    const encoder = new TextEncoder()
    bytes = encoder.encode(JSON.stringify({ changes: [] })).byteLength
    // Nothing awaits between this read and the send, so a second leave push sees what this one claims.
    for (const change of await unsyncedChanges()) {
      if (changes.length === api.PUSH_LIMIT) break
      const fp = fingerprint(change.data)
      if (leaving.has(leaveKey(change.data.id, fp))) continue
      const size = encoder.encode(JSON.stringify(change)).byteLength + (changes.length > 0 ? 1 : 0)
      // One that doesn't fit is skipped, not a stop: smaller ones after it may still go.
      if (leavingBytes + bytes + size > LEAVE_LIMIT_BYTES) continue
      changes.push(change)
      sent.push({ id: change.data.id, fp })
      bytes += size
    }
    if (changes.length === 0 || getSyncKey() !== key) return
    rememberLeavePush(sent)
    for (const { id, fp } of sent) leaving.add(leaveKey(id, fp))
    leavingBytes += bytes
  } catch {
    // The next round sends it.
    return
  }
  try {
    const results = await api.push(key, changes, { keepalive: true })
    ensureKey(key)
    const byId = new Map(sent.map((s) => [s.id, s.fp]))
    await db.transaction('rw', db.entries, db.syncState, async () => {
      for (const result of results) {
        const fp = byId.get(result.id)
        if (fp === undefined) continue
        if (result.status === 'ok') {
          const state = await db.syncState.get(result.id)
          if (!state || state.rev < result.rev) await db.syncState.put({ id: result.id, rev: result.rev, fp })
        }
        // Recorded, or refused (it never landed, so it can't come back): either way, nothing left to recognise.
        forgetLeavePush(result.id, fp)
      }
    })
  } catch {
    // No answer: the stored fingerprints let the next round recognise what landed.
  } finally {
    for (const { id, fp } of sent) leaving.delete(leaveKey(id, fp))
    leavingBytes -= bytes
  }
}

/**
 * Syncs on open, on coming back to the page, after Done and after a quiet spell; sends what it can on leaving.
 * Every trigger is a no-op without a key. Returns a function that stops it all.
 */
export function startSync(): () => void {
  const sync = () => void syncNow()
  // One return to the page fires focus, pageshow and visibilitychange together: wait a moment so they make one round.
  let comeback: ReturnType<typeof setTimeout> | undefined
  const onReturn = () => {
    clearTimeout(comeback)
    comeback = setTimeout(sync, RETURN_DEBOUNCE_MS)
  }
  const onVisibility = () => (document.visibilityState === 'hidden' ? pushOnLeave() : onReturn())

  let quiet: ReturnType<typeof setTimeout> | undefined
  let first = true
  // Any save moves the latest updatedAt; the first value is just the starting point.
  const saves = liveQuery(() => db.entries.orderBy('updatedAt').last()).subscribe({
    next: () => {
      if (first) {
        first = false
        return
      }
      clearTimeout(quiet)
      quiet = setTimeout(sync, QUIET_MS)
    },
    error: () => {},
  })

  window.addEventListener('pageshow', onReturn)
  window.addEventListener('focus', onReturn)
  window.addEventListener('pagehide', pushOnLeave)
  window.addEventListener('ts:done', sync)
  document.addEventListener('visibilitychange', onVisibility)
  if (document.readyState === 'complete') sync()
  else window.addEventListener('load', sync, { once: true })

  return () => {
    saves.unsubscribe()
    clearTimeout(quiet)
    clearTimeout(comeback)
    window.removeEventListener('load', sync)
    window.removeEventListener('pageshow', onReturn)
    window.removeEventListener('focus', onReturn)
    window.removeEventListener('pagehide', pushOnLeave)
    window.removeEventListener('ts:done', sync)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

/** Forgets what this device knew about its old space, once no round can still write to it. */
async function forgetSyncState(): Promise<void> {
  setSyncKey(null)
  await idle()
  await db.transaction('rw', db.syncState, db.syncMeta, async () => {
    await db.syncState.clear()
    await db.syncMeta.clear()
  })
}

/**
 * Switches this device to another space. Its entries come along: with no sync state, each one counts as unsynced
 * and is settled against the space's copy (or sent as new).
 */
export async function joinSpace(key: string): Promise<void> {
  await forgetSyncState()
  setSyncKey(key)
  await syncNow()
}

/** Stops syncing on this device. Entries stay here and on the server. */
export async function leaveSpace(): Promise<void> {
  await forgetSyncState()
}
