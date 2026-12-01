import { db, type Entry } from '../db/db'
import { deleteEntry, listEntries, purgeDeleted, PURGE_AFTER_MS, saveEntry } from '../db/entries'
import { joinSpace, leaveSpace, pushOnLeave, startSync, syncNow } from './engine'
import { getSyncKey, getSyncStatus, setSyncKey } from './state'
import { fakeServer } from './testing'

const KEY = 'test-key'
let server: Awaited<ReturnType<typeof fakeServer>>

function entry(id: string, text: string, extra: Partial<Entry> = {}): Entry {
  return { id, createdAt: 1000, updatedAt: 1000, text, mode: 'free', promptHidden: true, activeMs: 0, ...extra }
}

const texts = (entries: Entry[]) => entries.map((e) => e.text).sort()

beforeEach(async () => {
  server = await fakeServer(KEY)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('sync engine', () => {
  it('no key → syncNow does nothing and makes no request', async () => {
    await saveEntry(entry('a', 'hello'))
    await syncNow()
    pushOnLeave()
    await server.settled()
    expect(fetch).not.toHaveBeenCalled()
    expect(getSyncStatus().failing).toBe(false)
  })

  it('phone writes → desktop syncNow → entry appears in listEntries', async () => {
    setSyncKey(KEY)
    await server.phone.push([{ data: entry('p', 'from the phone'), baseRev: null }])
    await syncNow()
    expect(texts(await listEntries())).toEqual(['from the phone'])
  })

  it('desktop writes → syncNow → server has it; syncNow again sends nothing', async () => {
    setSyncKey(KEY)
    await saveEntry(entry('d', 'from the desk'))
    await syncNow()
    expect((await server.phone.all()).get('d')?.data.text).toBe('from the desk')
    expect(server.posts()).toHaveLength(1)
    await syncNow()
    expect(server.posts()).toHaveLength(1)
  })

  it('both edit one entry before syncing → both texts end up on both sides, one under a new id', async () => {
    setSyncKey(KEY)
    const [first] = await server.phone.push([{ data: entry('a', 'hello'), baseRev: null }])
    await syncNow()
    await server.phone.push([{ data: entry('a', 'hello from the phone'), baseRev: first.rev }])
    await saveEntry({ ...(await db.entries.get('a'))!, text: 'hello from the desk' })

    await syncNow()

    const local = await listEntries()
    expect(texts(local)).toEqual(['hello from the desk', 'hello from the phone'])
    expect(local.find((e) => e.id === 'a')?.text).toBe('hello from the phone')
    const remote = [...(await server.phone.all()).values()].map((r) => r.data)
    expect(texts(remote)).toEqual(['hello from the desk', 'hello from the phone'])
    expect(remote.find((e) => e.text === 'hello from the desk')?.id).not.toBe('a')
  })

  it('phone deletes, desktop edits → the edit survives on both sides', async () => {
    setSyncKey(KEY)
    const [first] = await server.phone.push([{ data: entry('a', 'keep me'), baseRev: null }])
    await syncNow()
    await server.phone.push([{ data: entry('a', 'keep me', { deletedAt: 5000 }), baseRev: first.rev }])
    await saveEntry({ ...(await db.entries.get('a'))!, text: 'keep me, edited' })

    await syncNow()

    expect(texts(await listEntries())).toEqual(['keep me, edited'])
    const onServer = (await server.phone.all()).get('a')!.data
    expect(onServer.text).toBe('keep me, edited')
    expect(onServer.deletedAt).toBeUndefined()
  })

  it("desktop 30-day wipe of a tombstone is pushed (fingerprint changed, updatedAt didn't)", async () => {
    setSyncKey(KEY)
    const now = Date.now()
    await saveEntry(entry('old', 'old words'))
    await syncNow()
    await deleteEntry('old', now - PURGE_AFTER_MS - 1000)
    await syncNow()
    expect((await server.phone.all()).get('old')?.data.text).toBe('old words')

    const before = (await db.entries.get('old'))!.updatedAt
    expect(await purgeDeleted(now)).toBe(1)
    expect((await db.entries.get('old'))!.updatedAt).toBe(before)
    await syncNow()

    const onServer = (await server.phone.all()).get('old')!.data
    expect(onServer.text).toBe('')
    expect(onServer.deletedAt).toBeDefined()
  })

  it('server unreachable → status failing true, entry still unsynced; next syncNow succeeds and failing false', async () => {
    setSyncKey(KEY)
    await saveEntry(entry('a', 'offline words'))
    server.setOffline(true)
    await syncNow()
    expect(getSyncStatus().failing).toBe(true)
    expect(getSyncStatus().lastSyncedAt).toBeNull()
    expect(await db.syncState.get('a')).toBeUndefined()

    server.setOffline(false)
    await syncNow()
    expect(getSyncStatus().failing).toBe(false)
    expect(getSyncStatus().lastSyncedAt).not.toBeNull()
    expect((await server.phone.all()).get('a')?.data.text).toBe('offline words')
  })

  it('three syncNow calls at once → two rounds at most', async () => {
    setSyncKey(KEY)
    await saveEntry(entry('a', 'once'))
    await Promise.all([syncNow(), syncNow(), syncNow()])
    // Each round starts with one pull; there is nothing to page through.
    expect(server.gets().length).toBeGreaterThanOrEqual(1)
    expect(server.gets().length).toBeLessThanOrEqual(2)
    expect(server.posts()).toHaveLength(1)
  })

  it('pushOnLeave uses keepalive and stays under 60 KB with 300 entries; the rest goes on the next syncNow', async () => {
    setSyncKey(KEY)
    const words = 'word '.repeat(300)
    await db.entries.bulkPut(Array.from({ length: 300 }, (_, i) => entry(`e${i}`, `${i} ${words}`)))

    pushOnLeave()
    await vi.waitFor(() => expect(server.posts()).toHaveLength(1))
    await server.settled()

    const [leave] = server.posts()
    expect(leave.keepalive).toBe(true)
    expect(new TextEncoder().encode(leave.body!).byteLength).toBeLessThanOrEqual(60 * 1024)
    const sent = (JSON.parse(leave.body!) as { changes: unknown[] }).changes.length
    expect(sent).toBeGreaterThan(0)
    expect(sent).toBeLessThan(300)
    expect((await server.phone.all()).size).toBe(sent)

    await syncNow()
    expect((await server.phone.all()).size).toBe(300)
    expect(await listEntries()).toHaveLength(300)
    // Everything settled: a further round sends nothing.
    const posts = server.posts().length
    await syncNow()
    expect(server.posts()).toHaveLength(posts)
  })

  it('pull of 450 entries pages through to all of them', async () => {
    setSyncKey(KEY)
    const all = Array.from({ length: 450 }, (_, i) => entry(`p${i}`, `phone ${i}`))
    for (let i = 0; i < all.length; i += 50) {
      await server.phone.push(all.slice(i, i + 50).map((data) => ({ data, baseRev: null })))
    }
    await syncNow()
    expect(await listEntries()).toHaveLength(450)
    expect(server.gets()).toHaveLength(3)
    expect(server.posts()).toHaveLength(0)
  })

  it('a round that changed entries dispatches ts:synced with their ids', async () => {
    setSyncKey(KEY)
    const seen: string[][] = []
    const onSynced = (e: Event) => seen.push((e as CustomEvent<{ ids: string[] }>).detail.ids)
    window.addEventListener('ts:synced', onSynced)
    try {
      await server.phone.push([
        { data: entry('x', 'one'), baseRev: null },
        { data: entry('y', 'two'), baseRev: null },
      ])
      await syncNow()
      expect(seen).toHaveLength(1)
      expect([...seen[0]].sort()).toEqual(['x', 'y'])

      await syncNow()
      expect(seen).toHaveLength(1)
    } finally {
      window.removeEventListener('ts:synced', onSynced)
    }
  })

  it('a pull never overwrites unsynced local text that does not start with it', async () => {
    setSyncKey(KEY)
    await saveEntry(entry('a', 'desk only'))
    await server.phone.push([{ data: entry('a', 'phone only'), baseRev: null }])
    await syncNow()
    expect(texts(await listEntries())).toEqual(['desk only', 'phone only'])
    expect(texts([...(await server.phone.all()).values()].map((r) => r.data))).toEqual(['desk only', 'phone only'])
  })

  it('joinSpace forgets old sync state, stores the key and sends local entries', async () => {
    await saveEntry(entry('a', 'mine'))
    await db.syncState.put({ id: 'a', rev: 99, fp: 'stale' })
    await db.syncMeta.put({ key: 'lastRev', value: 99 })
    await server.phone.push([{ data: entry('b', 'theirs'), baseRev: null }])

    await joinSpace(KEY)

    expect(getSyncKey()).toBe(KEY)
    expect(texts(await listEntries())).toEqual(['mine', 'theirs'])
    expect(texts([...(await server.phone.all()).values()].map((r) => r.data))).toEqual(['mine', 'theirs'])
  })

  it('leaveSpace forgets the key and sync state; entries stay', async () => {
    setSyncKey(KEY)
    await saveEntry(entry('a', 'stays'))
    await syncNow()
    await leaveSpace()
    expect(getSyncKey()).toBeNull()
    expect(await db.syncState.count()).toBe(0)
    expect(await db.syncMeta.count()).toBe(0)
    expect(texts(await listEntries())).toEqual(['stays'])
  })

  it('startSync syncs on start and on ts:done, and stops when asked', async () => {
    setSyncKey(KEY)
    const stop = startSync()
    await vi.waitFor(() => expect(server.gets().length).toBeGreaterThanOrEqual(1))
    await server.settled()
    await syncNow() // let the start round finish
    const gets = server.gets().length

    window.dispatchEvent(new Event('ts:done'))
    await vi.waitFor(() => expect(server.gets().length).toBeGreaterThan(gets))
    await syncNow()

    stop()
    const after = server.gets().length
    window.dispatchEvent(new Event('ts:done'))
    await syncNow()
    // Only the explicit syncNow above ran.
    expect(server.gets().length).toBe(after + 1)
  })
})
