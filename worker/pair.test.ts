// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { ensureSchema, resetSchemaCache } from './db.ts'
import worker from './index.ts'
import { testEnv } from './testing/fakeD1.ts'
import type { Env } from './env.ts'

// A real key's shape: 32 bytes, base64url, no padding (43 characters).
const KEY = 'a'.repeat(42) + 'Q'
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{3}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{3}$/
let env: Env
let now = 1_000_000

function call(path: string, init: RequestInit = {}, key: string | null = KEY) {
  const headers = new Headers(init.headers)
  if (key) headers.set('Authorization', `Bearer ${key}`)
  return worker.fetch(new Request(`https://x.test${path}`, { ...init, headers }), env)
}
const space = (word: unknown, key: string | null = KEY) =>
  call('/api/space', { method: 'POST', body: JSON.stringify({ setupWord: word }) }, key)
const newCode = async () =>
  (await (await call('/api/pair', { method: 'POST' })).json()) as {
    code: string
    expiresAt: number
  }
const claim = (code: string) => call('/api/pair/claim', { method: 'POST', body: JSON.stringify({ code }) }, null)
const status = (code: string, key: string | null = KEY) => call(`/api/pair/${code}`, {}, key)

beforeEach(async () => {
  resetSchemaCache()
  now = 1_000_000
  env = testEnv({ NOW: () => now })
  await ensureSchema(env.SYNC_DB)
})

describe('spaces', () => {
  it('space needs the setup word: wrong → 403, right → 201, again → 200', async () => {
    expect((await space('nope')).status).toBe(403)
    expect((await space('test-secret')).status).toBe(201)
    expect((await space('test-secret')).status).toBe(200)
  })

  it('setup word compare is exact (case and whitespace matter)', async () => {
    expect((await space('Test-Secret')).status).toBe(403)
    expect((await space(' test-secret')).status).toBe(403)
    expect((await space('test-secret ')).status).toBe(403)
    expect((await space(undefined)).status).toBe(403)
  })

  it('an empty setup word is refused', async () => {
    expect((await space('')).status).toBe(403)
  })

  it('no setup secret configured → nobody can make a space, not even with an empty word', async () => {
    resetSchemaCache()
    env = testEnv({ SYNC_SETUP_SECRET: undefined as unknown as string })
    await ensureSchema(env.SYNC_DB)
    expect((await space('')).status).toBe(503)
    expect((await space('anything')).status).toBe(503)
    resetSchemaCache()
    env = testEnv({ SYNC_SETUP_SECRET: '' })
    await ensureSchema(env.SYNC_DB)
    expect((await space('')).status).toBe(503)
  })

  it('a bearer that is not a 32-byte base64url key → 400', async () => {
    expect((await space('test-secret', 'short')).status).toBe(400)
    expect((await space('test-secret', 'a'.repeat(44))).status).toBe(400)
    expect((await space('test-secret', 'a'.repeat(42) + '+')).status).toBe(400)
    expect((await space('test-secret', 'a'.repeat(42) + '=')).status).toBe(400)
  })

  it('limiter says no → 429 on claim and on space', async () => {
    env = testEnv({
      PAIR_LIMITER: { limit: async () => ({ success: false }) },
    })
    expect((await space('test-secret')).status).toBe(429)
    expect((await claim('K7M-Q4P')).status).toBe(429)
  })
})

describe('pairing', () => {
  beforeEach(async () => {
    await space('test-secret')
  })

  it('pair without a space → 401', async () => {
    expect((await call('/api/pair', { method: 'POST' }, 'other')).status).toBe(401)
    expect((await call('/api/pair', { method: 'POST' }, null)).status).toBe(401)
  })

  it('code format', async () => {
    const { code, expiresAt } = await newCode()
    expect(code).toMatch(CODE_RE)
    expect(expiresAt).toBe(now + 10 * 60 * 1000)
  })

  it('claim returns the key; claim again → 404; status → claimed true', async () => {
    const { code } = await newCode()
    expect(await (await status(code)).json()).toEqual({
      claimed: false,
      expired: false,
    })
    const res = await claim(code)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ key: KEY })
    expect((await claim(code)).status).toBe(404)
    expect(await (await status(code)).json()).toEqual({
      claimed: true,
      expired: false,
    })
  })

  it("status needs the bearer of the code's space", async () => {
    const { code } = await newCode()
    expect((await status(code, null)).status).toBe(401)
    const other = 'b'.repeat(43)
    await space('test-secret', other)
    expect((await status(code, other)).status).toBe(404)
  })

  it('claim accepts "k7mq4p" for K7M-Q4P', async () => {
    await env.SYNC_DB.prepare('INSERT INTO pairCodes (code, spaceId, key, expiresAt) VALUES (?1, ?2, ?3, ?4)')
      .bind('K7M-Q4P', 'x', KEY, now + 1000)
      .run()
    expect(await (await claim('k7mq4p')).json()).toEqual({ key: KEY })
  })

  it('unknown code → 404', async () => {
    expect((await claim('AAA-AAA')).status).toBe(404)
    expect((await claim('')).status).toBe(404)
  })

  it('code older than 10 minutes → claim 404, status expired true', async () => {
    const { code } = await newCode()
    now += 10 * 60 * 1000 + 1
    expect((await claim(code)).status).toBe(404)
    expect(await (await status(code)).json()).toEqual({
      claimed: false,
      expired: true,
    })
  })

  it('POST /api/pair deletes codes expired over an hour ago but keeps recent ones', async () => {
    const old = await newCode()
    now += 30 * 60 * 1000
    const recent = await newCode()
    now += 41 * 60 * 1000 // old expired over an hour ago; recent expired 21 min ago
    await newCode()
    expect((await status(old.code)).status).toBe(404)
    expect(await (await status(recent.code)).json()).toEqual({ claimed: false, expired: true })
  })

  it('two claims racing for one code: only one gets the key', async () => {
    const { code } = await newCode()
    const raw = env.SYNC_DB
    let inner: Response | undefined
    let raced = false
    env = {
      ...env,
      SYNC_DB: {
        prepare: (sql: string) => raw.prepare(sql),
        batch: async (stmts: D1PreparedStatement[]) => {
          if (!raced) {
            raced = true
            // The other device's claim lands between this claim's start and its batch.
            inner = await claim(code)
          }
          return raw.batch(stmts)
        },
      } as unknown as D1Database,
    }
    const outer = await claim(code)
    expect([inner!.status, outer.status].sort()).toEqual([200, 404])
  })

  async function liveKeys() {
    const { results } = await env.SYNC_DB.prepare(
      'SELECT code FROM pairCodes WHERE key IS NOT NULL AND expiresAt <= ?1',
    )
      .bind(now)
      .run()
    return results.length
  }

  it('key column is NULL right after a successful claim', async () => {
    const { code } = await newCode()
    await claim(code)
    const row = await env.SYNC_DB.prepare('SELECT key FROM pairCodes WHERE code = ?1')
      .bind(code)
      .first<{ key: string | null }>()
    expect(row!.key).toBeNull()
  })

  it('no expired row keeps its key after a pair, status or claim request', async () => {
    for (const touch of [() => newCode(), () => status('AAA-AAA'), () => claim('AAA-AAA')]) {
      const { code } = await newCode()
      now += 10 * 60 * 1000
      expect(await liveKeys()).toBeGreaterThan(0)
      await touch()
      expect(await liveKeys()).toBe(0)
      expect((await status(code)).status).toBe(200) // still readable within the grace
    }
  })

  it('scheduled nulls expired keys and deletes rows past the grace', async () => {
    const { code } = await newCode()
    now += 10 * 60 * 1000
    await ensureSchema(env.SYNC_DB)
    await worker.scheduled!({} as ScheduledController, env)
    expect(await liveKeys()).toBe(0)
    expect((await status(code)).status).toBe(200)
    now += 61 * 60 * 1000
    await worker.scheduled!({} as ScheduledController, env)
    const { results } = await env.SYNC_DB.prepare('SELECT code FROM pairCodes').run()
    expect(results).toHaveLength(0)
  })

  it('a malformed escape in the status path → 404, not 500', async () => {
    expect((await status('%E0')).status).toBe(404)
  })
})
