import { createActiveTimer, FIRST_KEY_MS, IDLE_GAP_MS } from './activeTime'

test('constants', () => {
  expect(IDLE_GAP_MS).toBe(60_000)
  expect(FIRST_KEY_MS).toBe(2_000)
})

test('sums gaps between edits, ignoring gaps over a minute', () => {
  const t = createActiveTimer()
  expect(t.elapsedMs()).toBe(0)
  t.tick(0)
  t.tick(10_000)
  t.tick(200_000)
  t.tick(205_000)
  expect(t.elapsedMs()).toBe(2_000 + 10_000 + 5_000)
})

test('a gap of exactly one minute still counts', () => {
  const t = createActiveTimer()
  t.tick(0)
  t.tick(60_000)
  expect(t.elapsedMs()).toBe(62_000)
})
