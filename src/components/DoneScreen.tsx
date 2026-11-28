import { useEffect, useRef } from 'react'
import { DONE_REASSURANCE, doneCopy, type DoneStats } from '../lib/doneCopy'
import { HoverUnderline } from './HoverUnderline'

type Props = { stats: DoneStats; onKeepTyping: () => void; onBack: () => void }

export function DoneScreen({ stats, onKeepTyping, onBack }: Props) {
  const keepTyping = useRef<HTMLButtonElement>(null)
  const copy = doneCopy(stats)

  useEffect(() => keepTyping.current?.focus(), [])

  return (
    <section className="animate-fade-in mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-3 px-6">
      <p className="text-2xl sm:text-3xl">{copy.headline}</p>
      {copy.total && <p className="text-muted">{copy.total}</p>}
      <p className="text-muted mt-4">{DONE_REASSURANCE}</p>
      <div className="mt-10 flex gap-8">
        <button ref={keepTyping} type="button" onClick={onKeepTyping} className="group/underline hover:opacity-60">
          <HoverUnderline>Keep typing</HoverUnderline>
        </button>
        <button type="button" onClick={onBack} className="group/underline text-muted hover:text-fg">
          <HoverUnderline>Back to start</HoverUnderline>
        </button>
      </div>
    </section>
  )
}
