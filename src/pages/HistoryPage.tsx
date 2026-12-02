import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { ImportError, exportAll, exportMarkdown, importFromText } from '../db/backup'
import type { Entry } from '../db/db'
import { deleteAllEntries, deleteEntry, listEntries, restoreEntries } from '../db/entries'
import { clockTime, dayLabel, editedLabel } from '../lib/dates'
import { downloadBlob } from '../lib/download'
import { matches, snippet } from '../lib/search'
import { countWords, firstLine } from '../lib/words'
import { HoverUnderline } from '../components/HoverUnderline'

function groupByDay(entries: Entry[], now: number): [string, Entry[]][] {
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) {
    const label = dayLabel(entry.createdAt, now)
    groups.set(label, [...(groups.get(label) ?? []), entry])
  }
  return [...groups]
}

// The prompt only counts when it is shown, so a hidden prompt can't explain a match.
const searchable = (entry: Entry) =>
  entry.promptText && !entry.promptHidden ? `${entry.text}\n${entry.promptText}` : entry.text

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

async function download(build: () => Promise<{ filename: string; blob: Blob }>) {
  const { filename, blob } = await build()
  downloadBlob(filename, blob)
}

export function HistoryPage() {
  const entries = useLiveQuery(listEntries)
  const [status, setStatus] = useState('')
  // The last delete, until it is undone or another takes its place. Shown until they leave the page.
  const [undo, setUndo] = useState<{ ids: string[]; label: string } | null>(null)
  const [now] = useState(Date.now)
  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''
  const shown = entries?.filter((entry) => matches(searchable(entry), query))
  const fileInput = useRef<HTMLInputElement>(null)

  const onImport = async (file: File | undefined) => {
    if (!file) return
    try {
      const { added, updated, keptBoth } = await importFromText(await file.text())
      const n = added + updated + keptBoth
      const both =
        keptBoth === 0
          ? ''
          : keptBoth > 1
            ? ` ${keptBoth} had changed here too, so both versions of each are kept.`
            : n === 1
              ? ' It had changed here too, so both versions are kept.'
              : ' One had changed here too, so both of its versions are kept.'
      setStatus(`Imported ${n} ${n === 1 ? 'entry' : 'entries'}.${both}`)
    } catch (e) {
      setStatus(e instanceof ImportError ? e.message : "Couldn't read that file.")
    } finally {
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  // No confirm for one entry: it can be undone.
  const onDelete = async (entry: Entry) => {
    await deleteEntry(entry.id)
    setUndo({ ids: [entry.id], label: `Deleted "${firstLine(entry.text, 40)}"` })
  }

  // Everything at once is a big step for a stray click, so that one still asks.
  const onDeleteAll = async () => {
    const n = entries?.length ?? 0
    if (n === 0) return
    if (!window.confirm(`Delete all ${n === 1 ? 'entry' : `${n} entries`}?`)) return
    const ids = await deleteAllEntries()
    setStatus('')
    setUndo({ ids, label: `Deleted ${ids.length === 1 ? '1 entry' : `${ids.length} entries`}` })
  }

  const onUndo = async () => {
    if (!undo) return
    await restoreEntries(undo.ids)
    setUndo(null)
  }

  return (
    <main className={`mx-auto min-h-dvh max-w-[66ch] px-6 pt-10 ${undo ? 'pb-28' : 'pb-10'}`}>
      <header className="text-muted mb-12 flex items-baseline justify-between">
        <Link to="/" className="group/underline hover:text-fg">
          <HoverUnderline>Back</HoverUnderline>
        </Link>
        <h1 className="text-fg">History</h1>
        <span className="w-10" aria-hidden />
      </header>

      {entries?.length === 0 && (
        <p className="text-muted">
          Nothing here yet.{' '}
          <Link to="/" className="text-fg underline underline-offset-4">
            Start writing
          </Link>
        </p>
      )}

      {entries && entries.length > 0 && (
        <input
          type="search"
          aria-label="Search"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          className="placeholder:text-muted border-muted/40 focus:border-fg mb-12 w-full border-b bg-transparent pb-2 outline-none"
        />
      )}

      {searching && shown?.length === 0 && <p className="text-muted">Nothing matches "{query.trim()}".</p>}

      {shown &&
        groupByDay(shown, now).map(([label, group]) => (
          <section key={label} className="mb-12">
            <h2 className="text-muted mb-4 text-sm">{label}</h2>
            <ul className="flex flex-col gap-6">
              {group.map((entry) => {
                const title = firstLine(entry.text) || '…'
                // Show where the match is when the title doesn't already.
                const excerpt = searching && !matches(title, query) ? snippet(entry.text, query) : null
                const edited = editedLabel(entry, now)
                return (
                  <li key={entry.id} className="group flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <Link to={`/read/${entry.id}`} className="group/underline block truncate hover:opacity-60">
                        <HoverUnderline>{title}</HoverUnderline>
                      </Link>
                      {excerpt && <p className="text-muted mt-1 truncate text-sm">{excerpt}</p>}
                      <p className="text-muted mt-1 text-sm">
                        <span>{clockTime(entry.createdAt)}</span>
                        {edited && (
                          <>
                            {' · '}
                            <span>{edited}</span>
                          </>
                        )}
                        {' · '}
                        <span>{plural(countWords(entry.text), 'word')}</span>
                        {entry.promptText && !entry.promptHidden && (
                          <>
                            {' · '}
                            <span>{entry.promptText}</span>
                          </>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDelete(entry)}
                      className="group/underline text-muted hover:text-fg shrink-0 text-sm opacity-60 group-hover:opacity-100"
                    >
                      <HoverUnderline>Delete</HoverUnderline>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}

      <footer className="text-muted mt-16 flex flex-wrap items-baseline gap-6 text-sm">
        <button type="button" onClick={() => void download(exportAll)} className="group/underline hover:text-fg">
          <HoverUnderline>Export JSON</HoverUnderline>
        </button>
        <button type="button" onClick={() => void download(exportMarkdown)} className="group/underline hover:text-fg">
          <HoverUnderline>Export Markdown</HoverUnderline>
        </button>
        <button type="button" onClick={() => fileInput.current?.click()} className="group/underline hover:text-fg">
          <HoverUnderline>Import</HoverUnderline>
        </button>
        <Link to="/sync" className="group/underline hover:text-fg">
          <HoverUnderline>Sync</HoverUnderline>
        </Link>
        {entries && entries.length > 0 && (
          <button type="button" onClick={() => void onDeleteAll()} className="group/underline hover:text-fg">
            <HoverUnderline>Delete all</HoverUnderline>
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          aria-label="Import file"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => void onImport(e.target.files?.[0])}
        />
        {status && <p role="status">{status}</p>}
      </footer>

      {undo && (
        // Pinned to the bottom, so it is in reach wherever in the list the delete was.
        <div
          role="status"
          className="bg-bg animate-rise-in fixed inset-x-0 bottom-0 mx-auto flex max-w-[66ch] items-baseline justify-between gap-6 px-6 py-6 text-sm"
        >
          <span className="text-muted min-w-0 truncate">{undo.label}</span>
          <button type="button" onClick={() => void onUndo()} className="group/underline hover:text-muted shrink-0">
            <HoverUnderline>Undo</HoverUnderline>
          </button>
        </div>
      )}
    </main>
  )
}
