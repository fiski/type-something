import { authenticate, ensureSchema, pull, pushChange, type Change, type PushResult } from './db.ts'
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/sync') return handleSync(request, env)
    if (pathname.startsWith('/api/')) return json({ error: 'not found' }, 404)
    return env.ASSETS.fetch(request)
  },
}
