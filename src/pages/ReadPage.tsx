import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { HoverUnderline } from '../components/HoverUnderline'
import { getEntry } from '../db/entries'
import { dayLabel } from '../lib/dates'
import { downloadBlob, markdownBlob } from '../lib/download'
import { entryFilename, entryToMarkdown } from '../lib/markdown'
import { countWords } from '../lib/words'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function writtenAt(ts: number, now: number): string {
  const time = new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return `${dayLabel(ts, now)}, ${time}`
}

/** An entry to reread, with nothing to type into: a stray key can't change it. Edit opens it on the canvas. */
export function ReadPage() {
  const { id = '' } = useParams()
  // null once the lookup has answered with nothing; undefined while it is still loading.
  const entry = useLiveQuery(() => getEntry(id).then((e) => e ?? null), [id])
  const [now] = useState(Date.now)

  if (entry === null || entry?.deletedAt !== undefined || entry?.text.trim() === '') return <Navigate to="/history" replace />
  if (!entry) return null

  const showPrompt = entry.promptText && !entry.promptHidden
  return (
    <main className="mx-auto min-h-dvh max-w-[66ch] px-6 py-10">
      <header className="text-muted mb-16 flex items-baseline justify-between">
        <Link to="/history" className="group/underline hover:text-fg">
          <HoverUnderline>Back</HoverUnderline>
        </Link>
        <h1 className="sr-only">Read</h1>
        <Link to={`/write/${entry.id}`} className="group/underline hover:text-fg">
          <HoverUnderline>Edit</HoverUnderline>
        </Link>
      </header>
      <article className="animate-fade-in">
        {showPrompt && <p className="pb-6">{entry.promptText}</p>}
        <div className="text-(length:--text-writing) leading-relaxed break-words whitespace-pre-wrap">{entry.text}</div>
        <footer className="text-muted mt-16 flex flex-wrap items-baseline justify-between gap-6 text-sm">
          <p>
            {plural(countWords(entry.text), 'word')} · {writtenAt(entry.createdAt, now)}
          </p>
          <button
            type="button"
            onClick={() => downloadBlob(entryFilename(entry), markdownBlob(entryToMarkdown(entry)))}
            className="group/underline hover:text-fg"
          >
            <HoverUnderline>Download</HoverUnderline>
          </button>
        </footer>
      </article>
    </main>
  )
}
