import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { Env } from '../env.ts'

// A small D1 stand-in over node:sqlite, just enough for the Worker's queries.
export function createFakeD1(): D1Database {
  const sqlite = new DatabaseSync(':memory:')

  function statement(sql: string, params: SQLInputValue[] = []) {
    const self = {
      bind(...values: SQLInputValue[]) {
        return statement(sql, values)
      },
      async first<T>() {
        return (sqlite.prepare(sql).get(...params) as T | undefined) ?? null
      },
      async all<T>() {
        const results = sqlite.prepare(sql).all(...params) as T[]
        return { results, success: true, meta: { changes: 0 } }
      },
      async run() {
        // Like D1, a statement that reads (SELECT or RETURNING) hands its rows back in results.
        if (/^\s*select|\breturning\b/i.test(sql)) {
          const results = sqlite.prepare(sql).all(...params)
          return { results, success: true, meta: { changes: results.length } }
        }
        const info = sqlite.prepare(sql).run(...params)
        return { results: [], success: true, meta: { changes: Number(info.changes) } }
      },
    }
    return self
  }

  const db = {
    prepare: (sql: string) => statement(sql),
    // D1 batches are transactions: all or nothing.
    async batch(statements: ReturnType<typeof statement>[]) {
      sqlite.exec('BEGIN')
      try {
        const out = []
        for (const s of statements) out.push(await s.run())
        sqlite.exec('COMMIT')
        return out
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  return db as unknown as D1Database
}

export function testEnv(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response('asset') } as unknown as Fetcher,
    SYNC_DB: createFakeD1(),
    PAIR_LIMITER: { limit: async () => ({ success: true }) },
    SYNC_SETUP_SECRET: 'test-secret',
    ...overrides,
  }
}
