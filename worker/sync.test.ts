// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { pushChange, createSpace, ensureSchema, resetSchemaCache, spaceIdFromKey } from './db.ts'
import worker from './index.ts'
import { testEnv } from './testing/fakeD1.ts'
import type { Env } from './env.ts'

const KEY = 'key-one'
let env: Env

async function seed(key = KEY) {
  await ensureSchema(env.SYNC_DB)
  await createSpace(env.SYNC_DB, await spaceIdFromKey(key), 1)
}

function call(path: string, init: RequestInit = {}, key: string | null = KEY) {
  const headers = new Headers(init.headers)
  if (key) headers.set('Authorization', `Bearer ${key}`)
  return worker.fetch(new Request(`https://x.test${path}`, { ...init, headers }), env)
}

function push(changes: { data: { id: string; text?: string }; baseRev: number | null }[], key = KEY) {
  return call('/api/sync', { method: 'POST', body: JSON.stringify({ changes }) }, key)
}

type Pulled = { entries: { rev: number; data: unknown }[]; latestRev: number; more: boolean }
async function pulled(path: string, key: string | null = KEY) {
  return (await (await call(path, {}, key)).json()) as Pulled
}

beforeEach(async () => {
  resetSchemaCache()
  env = testEnv()
  await seed()
})

describe('sync endpoints', () => {
  it('wrong or missing key → 401', async () => {
    expect((await call('/api/sync?since=0', {}, null)).status).toBe(401)
    expect((await call('/api/sync?since=0', {}, 'nope')).status).toBe(401)
    expect((await push([], 'nope')).status).toBe(401)
  })

  it('malformed body → 400', async () => {
    const res = await call('/api/sync', { method: 'POST', body: '{"changes":[{"data":{}}]}' })
    expect(res.status).toBe(400)
  })

  it('push new entry (baseRev null) → ok with rev 1; pull since 0 returns it with latestRev 1', async () => {
    const res = await push([{ data: { id: 'a', text: 'hi' }, baseRev: null }])
    expect(await res.json()).toEqual({ results: [{ id: 'a', status: 'ok', rev: 1 }] })
    const got = await pulled('/api/sync?since=0')
    expect(got).toEqual({ entries: [{ rev: 1, data: { id: 'a', text: 'hi' } }], latestRev: 1, more: false })
  })

  it('push with the current rev → ok, rev increases; pull since previous rev returns only the change', async () => {
    await push([{ data: { id: 'a' }, baseRev: null }, { data: { id: 'b' }, baseRev: null }])
    const res = await push([{ data: { id: 'a', text: 'v2' }, baseRev: 1 }])
    expect(await res.json()).toEqual({ results: [{ id: 'a', status: 'ok', rev: 3 }] })
    const got = await pulled('/api/sync?since=2')
    expect(got).toEqual({ entries: [{ rev: 3, data: { id: 'a', text: 'v2' } }], latestRev: 3, more: false })
  })

  it('push with a stale baseRev → conflict with the server rev and data, nothing written', async () => {
    await push([{ data: { id: 'a', text: 'v1' }, baseRev: null }])
    await push([{ data: { id: 'a', text: 'v2' }, baseRev: 1 }])
    const res = await push([{ data: { id: 'a', text: 'mine' }, baseRev: 1 }])
    expect(await res.json()).toEqual({
      results: [{ id: 'a', status: 'conflict', rev: 2, data: { id: 'a', text: 'v2' } }],
    })
    const got = await pulled('/api/sync?since=0')
    expect(got.entries).toEqual([{ rev: 2, data: { id: 'a', text: 'v2' } }])
    // The conflict may burn a rev, so only the entries are checked, not a dense latestRev.
  })

  it('push with baseRev null for an id that exists → conflict', async () => {
    await push([{ data: { id: 'a', text: 'v1' }, baseRev: null }])
    const res = await push([{ data: { id: 'a', text: 'other' }, baseRev: null }])
    expect(await res.json()).toEqual({
      results: [{ id: 'a', status: 'conflict', rev: 1, data: { id: 'a', text: 'v1' } }],
    })
  })

  it('pull pages: 250 entries, limit 200 → 200 + more: true, then 50 + more: false', async () => {
    for (let start = 0; start < 250; start += 50) {
      const changes = Array.from({ length: 50 }, (_, i) => ({ data: { id: `e${start + i}` }, baseRev: null }))
      await push(changes)
    }
    const first = await pulled('/api/sync?since=0&limit=200')
    expect(first.entries).toHaveLength(200)
    expect(first.more).toBe(true)
    const second = await pulled(`/api/sync?since=${first.latestRev}&limit=200`)
    expect(second.entries).toHaveLength(50)
    expect(second.more).toBe(false)
    expect(second.latestRev).toBe(250)
  })

  it('two spaces never see each other\'s entries', async () => {
    await seed('key-two')
    await push([{ data: { id: 'a', text: 'mine' }, baseRev: null }])
    const other = await pulled('/api/sync?since=0', 'key-two')
    expect(other).toEqual({ entries: [], latestRev: 0, more: false })
    // The same id in another space is a fresh entry, not a conflict.
    const res = await push([{ data: { id: 'a', text: 'theirs' }, baseRev: null }], 'key-two')
    expect(await res.json()).toEqual({ results: [{ id: 'a', status: 'ok', rev: 1 }] })
  })

  it('non-/api path is passed to ASSETS', async () => {
    const res = await call('/history', {}, null)
    expect(await res.text()).toBe('asset')
  })
})

// Wraps a D1 so a competing push can land right after a chosen read, which is
// the only moment these races can happen.
function withRace(db: D1Database, after: (sql: string) => Promise<void>): D1Database {
  const wrap = (stmt: D1PreparedStatement, sql: string): D1PreparedStatement =>
    ({
      inner: stmt,
      bind: (...v: unknown[]) => wrap(stmt.bind(...v), sql),
      first: stmt.first.bind(stmt),
      run: stmt.run.bind(stmt),
      all: async () => {
        const out = await stmt.all()
        await after(sql)
        return out
      },
    }) as unknown as D1PreparedStatement
  return {
    prepare: (sql: string) => wrap(db.prepare(sql), sql),
    batch: async (stmts: { inner: D1PreparedStatement; sql?: string }[]) => {
      const out = await db.batch(stmts.map((s) => s.inner))
      await after('batch')
      return out
    },
  } as unknown as D1Database
}

describe('races between devices', () => {
  it('a successful push returns its own rev even if another device pushes right after', async () => {
    const raw = env.SYNC_DB
    const spaceId = await spaceIdFromKey(KEY)
    let raced = false
    env = { ...env, SYNC_DB: withRace(raw, async () => {
      if (raced) return
      raced = true
      await pushChange(raw, spaceId, { data: { id: 'a', text: 'B' } as { id: string }, baseRev: 1 })
    }) }
    const res = await push([{ data: { id: 'a', text: 'A' }, baseRev: null }])
    expect(await res.json()).toEqual({ results: [{ id: 'a', status: 'ok', rev: 1 }] })
  })

  it('pull never reports a latestRev beyond the entries it returned', async () => {
    await push([{ data: { id: 'a' }, baseRev: null }])
    const raw = env.SYNC_DB
    const spaceId = await spaceIdFromKey(KEY)
    let raced = false
    env = { ...env, SYNC_DB: withRace(raw, async (sql) => {
      if (raced || !(sql === 'batch' || /FROM entries/.test(sql))) return
      raced = true
      await pushChange(raw, spaceId, { data: { id: 'b' }, baseRev: null })
    }) }
    const got = await pulled('/api/sync?since=0')
    expect(got.entries.map((e) => e.rev)).toEqual([1])
    expect(got.latestRev).toBe(1)
    // The next pull still gets the push that raced.
    env = { ...env, SYNC_DB: raw }
    expect((await pulled('/api/sync?since=1')).entries.map((e) => e.rev)).toEqual([2])
  })
})
