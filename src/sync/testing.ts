// Test-only: a real sync server in memory. The app's `fetch` is routed to the Worker's handler over a fake D1,
// so the engine is tested against the actual push and pull rules rather than a mock of them.
import { vi } from 'vitest'
import { createSpace, ensureSchema, resetSchemaCache, spaceIdFromKey } from '../../worker/db.ts'
import worker from '../../worker/index.ts'
import { testEnv } from '../../worker/testing/fakeD1.ts'
import type { Entry } from '../db/db'

export type SeenRequest = { method: string; url: string; keepalive: boolean; body: string | null }
type Pulled = { entries: { rev: number; data: Entry }[]; latestRev: number; more: boolean }
type Results = { results: ({ id: string; status: 'ok'; rev: number } | { id: string; status: 'conflict'; rev: number; data: Entry })[] }

export async function fakeServer(key: string) {
  resetSchemaCache()
  const env = testEnv()
  await ensureSchema(env.SYNC_DB)
  await createSpace(env.SYNC_DB, await spaceIdFromKey(key), 1)

  const requests: SeenRequest[] = []
  const inFlight = new Set<Promise<unknown>>()
  let offline = false
  // The request reaches the server, but the answer never gets back (a page closed before its keepalive returned).
  let loseResponses = false
  // Runs once, just before the next POST reaches the server: another device's write landing mid-round.
  let beforeNextPost: (() => Promise<unknown>) | null = null

  const fetchStub = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const done = (async () => {
      if (offline) throw new TypeError('Failed to fetch')
      const request = new Request(new URL(String(input), 'https://x.test'), init)
      if (request.method === 'POST' && beforeNextPost) {
        const competing = beforeNextPost
        beforeNextPost = null
        await competing()
      }
      requests.push({
        method: request.method,
        url: request.url,
        keepalive: init.keepalive === true,
        body: typeof init.body === 'string' ? init.body : null,
      })
      const response = await worker.fetch(request, env)
      if (loseResponses) throw new TypeError('Failed to fetch')
      return response
    })()
    inFlight.add(done)
    void done.catch(() => {}).finally(() => inFlight.delete(done))
    return done
  })
  vi.stubGlobal('fetch', fetchStub)

  // The other device: talks to the server directly, never through the stubbed fetch.
  function call(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${key}`)
    return worker.fetch(new Request(`https://x.test${path}`, { ...init, headers }), env)
  }

  const phone = {
    async pull(since = 0): Promise<Pulled> {
      return (await (await call(`/api/sync?since=${since}&limit=200`)).json()) as Pulled
    },
    /** Everything on the server, latest version of each entry, by id. */
    async all(): Promise<Map<string, { rev: number; data: Entry }>> {
      const out = new Map<string, { rev: number; data: Entry }>()
      let since = 0
      for (;;) {
        const page = await phone.pull(since)
        for (const row of page.entries) out.set(row.data.id, row)
        since = page.latestRev
        if (!page.more) return out
      }
    },
    async push(changes: { data: Entry; baseRev: number | null }[]): Promise<Results['results']> {
      const res = await call('/api/sync', { method: 'POST', body: JSON.stringify({ changes }) })
      return ((await res.json()) as Results).results
    },
  }

  return {
    env,
    requests,
    phone,
    beforeNextPost(run: () => Promise<unknown>) {
      beforeNextPost = run
    },
    setOffline(value: boolean) {
      offline = value
    },
    loseResponses(value: boolean) {
      loseResponses = value
    },
    /** Waits until no request is in flight (for fire-and-forget pushes). */
    async settled() {
      while (inFlight.size > 0) await Promise.allSettled([...inFlight])
    },
    posts: () => requests.filter((r) => r.method === 'POST'),
    gets: () => requests.filter((r) => r.method === 'GET'),
  }
}
