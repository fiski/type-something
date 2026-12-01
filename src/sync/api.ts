import type { Entry } from '../db/db'

export type PulledPage = { entries: { rev: number; data: Entry }[]; latestRev: number; more: boolean }
export type Change = { data: Entry; baseRev: number | null }
export type PushResult = { id: string; status: 'ok'; rev: number } | { id: string; status: 'conflict'; rev: number; data: Entry }

/** The server's page size cap; asking for more just gets this many. */
export const PULL_LIMIT = 200
/** The server refuses more changes than this in one push. */
export const PUSH_LIMIT = 50

function headers(key: string): HeadersInit {
  return { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
}

// Anything but a 2xx is a failed round: the caller tries again at the next trigger.
async function body<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`sync request failed: ${res.status}`)
  return (await res.json()) as T
}

export async function pull(key: string, since: number, limit: number = PULL_LIMIT): Promise<PulledPage> {
  const res = await fetch(`/api/sync?since=${since}&limit=${limit}`, { headers: headers(key) })
  return body<PulledPage>(res)
}

export async function push(key: string, changes: Change[], { keepalive = false } = {}): Promise<PushResult[]> {
  const res = await fetch('/api/sync', {
    method: 'POST',
    headers: headers(key),
    body: JSON.stringify({ changes }),
    keepalive,
  })
  return (await body<{ results: PushResult[] }>(res)).results
}
