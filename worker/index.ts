import {
  authenticate,
  claimPairCode,
  createPairCode,
  createSpace,
  ensureSchema,
  normalizeCode,
  pairStatus,
  pull,
  pushChange,
  spaceIdFromKey,
  sweepPairCodes,
  type Change,
  type PushResult,
} from './db.ts'
import type { Env } from './env.ts'

const MAX_PULL = 200
const MAX_CHANGES = 50

function json(body: unknown, status = 200) {
  return Response.json(body, { status })
}

function isChange(value: unknown): value is Change {
  if (typeof value !== 'object' || value === null) return false
  const { data, baseRev } = value as Record<string, unknown>
  if (typeof data !== 'object' || data === null) return false
  if (typeof (data as { id?: unknown }).id !== 'string') return false
  return baseRev === null || (typeof baseRev === 'number' && Number.isInteger(baseRev))
}

async function handleSync(request: Request, env: Env): Promise<Response> {
  await ensureSchema(env.SYNC_DB)
  const spaceId = await authenticate(request, env.SYNC_DB)
  if (!spaceId) return json({ error: 'unauthorized' }, 401)

  if (request.method === 'GET') {
    const params = new URL(request.url).searchParams
    const since = Number(params.get('since') ?? 0)
    const limit = Number(params.get('limit') ?? MAX_PULL)
    if (!Number.isInteger(since) || since < 0 || !Number.isInteger(limit) || limit < 1) {
      return json({ error: 'bad request' }, 400)
    }
    return json(await pull(env.SYNC_DB, spaceId, since, Math.min(limit, MAX_PULL)))
  }

  if (request.method === 'POST') {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return json({ error: 'bad request' }, 400)
    }
    const changes = (body as { changes?: unknown } | null)?.changes
    if (!Array.isArray(changes) || changes.length > MAX_CHANGES || !changes.every(isChange)) {
      return json({ error: 'bad request' }, 400)
    }
    const results: PushResult[] = []
    for (const change of changes) results.push(await pushChange(env.SYNC_DB, spaceId, change))
    return json({ results })
  }

  return json({ error: 'method not allowed' }, 405)
}

const now = (env: Env) => (env.NOW ?? Date.now)()

function bearer(request: Request): string | null {
  return /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1] ?? null
}

async function rateLimited(request: Request, env: Env): Promise<boolean> {
  const key = request.headers.get('cf-connecting-ip') ?? 'unknown'
  return !(await env.PAIR_LIMITER.limit({ key })).success
}

// Equal-length UTF-8 compare that does not exit early. A length mismatch is just false.
function sameWord(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  if (x.byteLength !== y.byteLength) return false
  const native = (
    crypto.subtle as {
      timingSafeEqual?: (a: BufferSource, b: BufferSource) => boolean
    }
  ).timingSafeEqual
  if (native) return native.call(crypto.subtle, x, y)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json()
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

// What the app makes: 32 random bytes, base64url without padding.
const KEY_FORMAT = /^[A-Za-z0-9_-]{43}$/

async function handleSpace(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405)
  // No secret configured must not mean an empty word gets in: nobody can make a space until one is set.
  if (!env.SYNC_SETUP_SECRET) return json({ error: 'not configured' }, 503)
  if (await rateLimited(request, env)) return json({ error: 'rate limited' }, 429)
  const key = bearer(request)
  if (!key) return json({ error: 'unauthorized' }, 401)
  // A short or odd key would make a space anyone could guess their way into.
  if (!KEY_FORMAT.test(key)) return json({ error: 'bad request' }, 400)
  const { setupWord } = await readBody(request)
  if (typeof setupWord !== 'string' || setupWord === '' || !sameWord(setupWord, env.SYNC_SETUP_SECRET)) {
    return json({ error: 'forbidden' }, 403)
  }
  await ensureSchema(env.SYNC_DB)
  const created = await createSpace(env.SYNC_DB, await spaceIdFromKey(key), now(env))
  return json({ ok: true }, created ? 201 : 200)
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

async function handlePair(request: Request, env: Env, pathname: string): Promise<Response> {
  await ensureSchema(env.SYNC_DB)
  if (pathname === '/api/pair/claim') {
    if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405)
    if (await rateLimited(request, env)) return json({ error: 'rate limited' }, 429)
    await sweepPairCodes(env.SYNC_DB, now(env))
    const code = normalizeCode((await readBody(request)).code)
    const key = code ? await claimPairCode(env.SYNC_DB, code, now(env)) : null
    return key ? json({ key }) : json({ error: 'not found' }, 404)
  }

  await sweepPairCodes(env.SYNC_DB, now(env))
  const spaceId = await authenticate(request, env.SYNC_DB)
  if (!spaceId) return json({ error: 'unauthorized' }, 401)

  if (pathname === '/api/pair') {
    if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405)
    return json(await createPairCode(env.SYNC_DB, spaceId, bearer(request)!, now(env)))
  }

  const code = normalizeCode(safeDecode(pathname.slice('/api/pair/'.length)))
  if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  const status = code ? await pairStatus(env.SYNC_DB, spaceId, code, now(env)) : null
  return status ? json(status) : json({ error: 'not found' }, 404)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/sync') return handleSync(request, env)
    if (pathname === '/api/space') return handleSpace(request, env)
    if (pathname === '/api/pair' || pathname.startsWith('/api/pair/')) return handlePair(request, env, pathname)
    if (pathname.startsWith('/api/')) return json({ error: 'not found' }, 404)
    return env.ASSETS.fetch(request)
  },
  // Cron Trigger: bounds a plaintext key's life to about an hour past expiry even if nobody pairs again.
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    await ensureSchema(env.SYNC_DB)
    await sweepPairCodes(env.SYNC_DB, now(env))
  },
}
