export const DONE_REASSURANCE = "It's saved. You can always come back and type more."

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function formatDuration(ms: number): string {
  if (ms < 60_000) return 'under a minute'
  return plural(Math.round(ms / 60_000), 'minute')
}

export type DoneStats = { isNew: boolean; wordsAdded: number; totalWords: number; activeMs: number }

export function doneCopy({ isNew, wordsAdded, totalWords, activeMs }: DoneStats): { headline: string; total?: string } {
  const verb = isNew ? 'wrote' : 'added'
  const headline = `You ${verb} ${plural(wordsAdded, 'word')} in ${formatDuration(activeMs)}.`
  return isNew ? { headline } : { headline, total: `${plural(totalWords, 'word')} in total.` }
}
