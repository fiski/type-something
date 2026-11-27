import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate } from 'react-router'
import type { EntryMode } from '../db/db'
import { latestUnfinished } from '../db/entries'
import { firstLine } from '../lib/words'

export function StartPage() {
  const navigate = useNavigate()
  const unfinished = useLiveQuery(latestUnfinished)
  const start = (mode: EntryMode) => navigate(`/write/${crypto.randomUUID()}?mode=${mode}`)

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-12 px-6 py-16">
      <h1 className="text-muted text-base">type something</h1>
      <div className="flex flex-col items-start gap-5 text-2xl sm:text-3xl">
        <button type="button" onClick={() => start('free')} className="text-left hover:opacity-60">
          Just type something
        </button>
        <button type="button" onClick={() => start('prompted')} className="text-left hover:opacity-60">
          Give me something to type about
        </button>
      </div>
      <nav className="text-muted flex flex-col items-start gap-3">
        {unfinished && (
          <Link to={`/write/${unfinished.id}`} className="hover:text-fg">
            Continue: "{firstLine(unfinished.text)}"
          </Link>
        )}
        <Link to="/history" className="hover:text-fg">
          History
        </Link>
      </nav>
    </main>
  )
}
