import type { Entry } from '../db/db'

/** "Fri 27 Nov 2026, 08:05": always absolute, since an exported file outlives "Today". */
export function exportDate(ts: number): string {
  const d = new Date(ts)
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'short' })
  const month = d.toLocaleDateString('en-GB', { month: 'short' })
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return `${weekday} ${d.getDate()} ${month} ${d.getFullYear()}, ${time}`
}

/** One entry as Markdown: a heading with when, the prompt if it was shown, then the text as written. */
export function entryToMarkdown(entry: Entry, level: 1 | 2 = 1): string {
  const parts = [`${'#'.repeat(level)} ${exportDate(entry.createdAt)}`]
  // A hidden prompt stays hidden here too, as on the read page.
  if (entry.promptText && !entry.promptHidden) parts.push(`*${entry.promptText}*`)
  parts.push(entry.text.trim())
  return `${parts.join('\n\n')}\n`
}

/** Every entry in one file, oldest first, so it reads like a journal. */
export function entriesToMarkdown(entries: Entry[]): string {
  const oldestFirst = [...entries].sort((a, b) => a.createdAt - b.createdAt)
  return ['# type something\n', ...oldestFirst.map((e) => entryToMarkdown(e, 2))].join('\n')
}

export function localDateKey(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** A file name for one entry: its date and the first few words, safe on every OS. */
export function entryFilename(entry: Entry): string {
  const words = entry.text
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 6)
    .join('-')
    .slice(0, 50)
    .replace(/-$/, '')
  return `${localDateKey(entry.createdAt)}${words ? `-${words}` : ''}.md`
}
