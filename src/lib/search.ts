const fold = (s: string) => s.toLocaleLowerCase()

/** A plain case-insensitive substring test. An empty query matches everything. */
export function matches(text: string, query: string): boolean {
  const q = fold(query.trim())
  return q === '' || fold(text).includes(q)
}

/**
 * The first match with some text either side, on one line, so a row can show why it matched.
 * Null when the query isn't in the text.
 */
export function snippet(text: string, query: string, around = 30): string | null {
  const q = fold(query.trim())
  if (!q) return null
  const flat = text.replace(/\s+/g, ' ')
  const at = fold(flat).indexOf(q)
  if (at === -1) return null
  const start = Math.max(0, at - around)
  const end = Math.min(flat.length, at + q.length + around)
  return `${start > 0 ? '…' : ''}${flat.slice(start, end).trim()}${end < flat.length ? '…' : ''}`
}
