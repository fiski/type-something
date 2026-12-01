// The server never interprets an entry beyond its id; data is stored as JSON text.
export type EntryLike = { id: string }

export type Change = { data: EntryLike; baseRev: number | null }
export type PushResult =
  { id: string; status: 'ok'; rev: number } | { id: string; status: 'conflict'; rev: number; data: EntryLike }

let schemaReady: Promise<void> | undefined

// Tables are created by the Worker itself, once per isolate, so there are no
// migration files and no change to the build settings.
export function ensureSchema(db: D1Database): Promise<void> {
  schemaReady ??= db
    .batch([
      db.prepare(
        'CREATE TABLE IF NOT EXISTS spaces (id TEXT PRIMARY KEY, nextRev INTEGER NOT NULL, createdAt INTEGER NOT NULL)',
      ),
      db.prepare(
        'CREATE TABLE IF NOT EXISTS entries (spaceId TEXT, id TEXT, rev INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (spaceId, id))',
      ),
      db.prepare('CREATE INDEX IF NOT EXISTS entriesByRev ON entries (spaceId, rev)'),
      db.prepare(
        'CREATE TABLE IF NOT EXISTS pairCodes (code TEXT PRIMARY KEY, spaceId TEXT, key TEXT, expiresAt INTEGER, claimedAt INTEGER)',
      ),
    ])
    .then(() => undefined)
    .catch((error) => {
      // Let the next request try again instead of caching a failure.
      schemaReady = undefined
      throw error
    })
  return schemaReady
}

// Tests use a fresh database per test, so they need to forget the cached promise.
export function resetSchemaCache() {
  schemaReady = undefined
}

export async function spaceIdFromKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// True when this call created the space, false when it already existed.
export async function createSpace(db: D1Database, spaceId: string, now: number): Promise<boolean> {
  const { results } = await db
    .prepare('INSERT OR IGNORE INTO spaces (id, nextRev, createdAt) VALUES (?1, 1, ?2) RETURNING id')
    .bind(spaceId, now)
    .run()
  return results.length > 0
}

export async function spaceExists(db: D1Database, spaceId: string): Promise<boolean> {
  const row = await db.prepare('SELECT id FROM spaces WHERE id = ?1').bind(spaceId).first()
  return row !== null
}

// Bearer key -> space id, or null when the header is missing or the space is unknown.
export async function authenticate(request: Request, db: D1Database): Promise<string | null> {
  const match = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')
  if (!match) return null
  const spaceId = await spaceIdFromKey(match[1])
  return (await spaceExists(db, spaceId)) ? spaceId : null
}

export async function pull(db: D1Database, spaceId: string, since: number, limit: number) {
  // One batch is one transaction, so nextRev can never cover a push the entries
  // query did not see (the client would otherwise skip that change for good).
  const [rows, space] = await db.batch([
    db
      .prepare('SELECT rev, data FROM entries WHERE spaceId = ?1 AND rev > ?2 ORDER BY rev LIMIT ?3')
      .bind(spaceId, since, limit + 1),
    db.prepare('SELECT nextRev FROM spaces WHERE id = ?1').bind(spaceId),
  ])
  const results = rows.results as { rev: number; data: string }[]
  const nextRev = (space.results[0] as { nextRev: number } | undefined)?.nextRev ?? 1
  const more = results.length > limit
  const page = results.slice(0, limit)
  // When paging, latestRev is where this page ends so the next pull continues from it.
  const latestRev = more ? page[page.length - 1].rev : nextRev - 1
  return {
    entries: page.map((row) => ({ rev: row.rev, data: JSON.parse(row.data) as EntryLike })),
    latestRev,
    more,
  }
}

// Compare-and-set: the write only lands when the stored rev is the one the client
// built on (baseRev null means "new", which never matches an existing row).
// The rev is taken inside the transaction (RETURNING), never read back afterwards,
// or another device's push could slip in between. A conflict may burn a rev; gaps are fine.
export async function pushChange(db: D1Database, spaceId: string, change: Change): Promise<PushResult> {
  const id = change.data.id
  const [, upsert] = await db.batch([
    db.prepare('UPDATE spaces SET nextRev = nextRev + 1 WHERE id = ?1').bind(spaceId),
    db
      .prepare(
        `INSERT INTO entries (spaceId, id, rev, data)
         VALUES (?1, ?2, (SELECT nextRev - 1 FROM spaces WHERE id = ?1), ?3)
         ON CONFLICT (spaceId, id) DO UPDATE SET rev = excluded.rev, data = excluded.data
         WHERE entries.rev = ?4
         RETURNING rev`,
      )
      .bind(spaceId, id, JSON.stringify(change.data), change.baseRev),
  ])
  const written = upsert.results[0] as { rev: number } | undefined
  if (written) return { id, status: 'ok', rev: written.rev }
  const row = await db
    .prepare('SELECT rev, data FROM entries WHERE spaceId = ?1 AND id = ?2')
    .bind(spaceId, id)
    .first<{ rev: number; data: string }>()
  return { id, status: 'conflict', rev: row?.rev ?? 0, data: JSON.parse(row?.data ?? 'null') as EntryLike }
}

export const PAIR_TTL_MS = 10 * 60 * 1000
// Expired or claimed codes stay readable (GET /api/pair/:code) for this long, then get deleted.
export const PAIR_GRACE_MS = 60 * 60 * 1000
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

function randomCode(): string {
  // 256 % 31 !== 0, so reject bytes past the last whole multiple to avoid bias.
  const limit = 256 - (256 % CODE_ALPHABET.length)
  let out = ''
  while (out.length < 6) {
    for (const byte of crypto.getRandomValues(new Uint8Array(12))) {
      if (byte < limit && out.length < 6) out += CODE_ALPHABET[byte % CODE_ALPHABET.length]
    }
  }
  return `${out.slice(0, 3)}-${out.slice(3)}`
}

// "k7mq4p", "K7M-Q4P" -> "K7M-Q4P"; anything else -> null.
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const flat = input.replace(/-/g, '').toUpperCase()
  if (!new RegExp(`^[${CODE_ALPHABET}]{6}$`).test(flat)) return null
  return `${flat.slice(0, 3)}-${flat.slice(3)}`
}

// The plaintext key must not outlive its code: null it the moment a code expires, and
// delete the row itself once it is past the grace window.
export async function sweepPairCodes(db: D1Database, now: number): Promise<void> {
  await db.batch([
    db.prepare('UPDATE pairCodes SET key = NULL WHERE expiresAt <= ?1 AND key IS NOT NULL').bind(now),
    db.prepare('DELETE FROM pairCodes WHERE expiresAt < ?1').bind(now - PAIR_GRACE_MS),
  ])
}

export async function createPairCode(db: D1Database, spaceId: string, key: string, now: number) {
  await sweepPairCodes(db, now)
  const expiresAt = now + PAIR_TTL_MS
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = randomCode()
    try {
      await db
        .prepare('INSERT INTO pairCodes (code, spaceId, key, expiresAt) VALUES (?1, ?2, ?3, ?4)')
        .bind(code, spaceId, key, expiresAt)
        .run()
      return { code, expiresAt }
    } catch (error) {
      // Only a primary-key collision means "draw another"; anything else is a real failure.
      if (!/unique|primary key|constraint/i.test(String((error as Error)?.message ?? error))) throw error
    }
  }
  throw new Error('could not allocate a pairing code')
}

export async function pairStatus(db: D1Database, spaceId: string, code: string, now: number) {
  const row = await db
    .prepare('SELECT expiresAt, claimedAt FROM pairCodes WHERE code = ?1 AND spaceId = ?2')
    .bind(code, spaceId)
    .first<{ expiresAt: number; claimedAt: number | null }>()
  if (!row) return null
  return { claimed: row.claimedAt !== null, expired: row.expiresAt <= now }
}

// Single use even when claims race: the read of the key and the update that
// consumes it are one batch (one transaction). Only a returned row from the
// UPDATE means this claim won; RETURNING would show the nulled key, so the
// SELECT in the same batch reads it.
export async function claimPairCode(db: D1Database, code: string, now: number): Promise<string | null> {
  const [read, update] = await db.batch([
    db.prepare('SELECT key FROM pairCodes WHERE code = ?1 AND key IS NOT NULL AND expiresAt > ?2').bind(code, now),
    db
      .prepare(
        'UPDATE pairCodes SET key = NULL, claimedAt = ?2 WHERE code = ?1 AND key IS NOT NULL AND expiresAt > ?2 RETURNING code',
      )
      .bind(code, now),
  ])
  if (update.results.length === 0) return null
  return (read.results[0] as { key: string } | undefined)?.key ?? null
}
