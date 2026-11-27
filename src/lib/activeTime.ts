export const IDLE_GAP_MS = 60_000
export const FIRST_KEY_MS = 2_000

export type ActiveTimer = { tick(now: number): void; elapsedMs(): number }

/** Active writing time: gaps between edits, ignoring pauses longer than IDLE_GAP_MS. */
export function createActiveTimer(): ActiveTimer {
  let last: number | undefined
  let total = 0
  return {
    tick(now) {
      if (last === undefined) total += FIRST_KEY_MS
      else if (now - last <= IDLE_GAP_MS) total += now - last
      last = now
    },
    elapsedMs: () => total,
  }
}
