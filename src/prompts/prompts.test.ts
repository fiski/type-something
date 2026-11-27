import { CATEGORIES, PROMPTS, getPrompt, newPrompt, promptOfTheDay, similarPrompt } from './prompts'

test('data: ~100 prompts, unique kebab ids, every category used', () => {
  expect(PROMPTS.length).toBeGreaterThanOrEqual(90)
  expect(new Set(PROMPTS.map((p) => p.id)).size).toBe(PROMPTS.length)
  PROMPTS.forEach((p) => expect(p.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/))
  PROMPTS.forEach((p) => expect(CATEGORIES).toContain(p.category))
  CATEGORIES.forEach((c) => expect(PROMPTS.some((p) => p.category === c)).toBe(true))
})

test('getPrompt finds by id and returns undefined for unknown ids', () => {
  expect(getPrompt(PROMPTS[3].id)).toEqual(PROMPTS[3])
  expect(getPrompt('no-longer-exists')).toBeUndefined()
})

test('promptOfTheDay is stable within a local day and varies across days', () => {
  expect(promptOfTheDay(new Date(2026, 10, 27, 0, 5)).id).toBe(promptOfTheDay(new Date(2026, 10, 27, 23, 55)).id)
  const ids = new Set(Array.from({ length: 30 }, (_, i) => promptOfTheDay(new Date(2026, 0, 1 + i)).id))
  expect(ids.size).toBeGreaterThan(10)
})

test('newPrompt never returns the current one', () => {
  const cur = PROMPTS[0].id
  for (let i = 0; i < 200; i++) expect(newPrompt(cur).id).not.toBe(cur)
})

test('similarPrompt stays in category and never repeats', () => {
  const cur = PROMPTS[0]
  for (let i = 0; i < 200; i++) {
    const p = similarPrompt(cur.id)
    expect(p.id).not.toBe(cur.id)
    expect(p.category).toBe(cur.category)
  }
})

test('similarPrompt falls back to newPrompt for an unknown id', () => {
  expect(PROMPTS).toContainEqual(similarPrompt('no-longer-exists'))
})

test('similarPrompt falls back when the category has no other prompt', () => {
  const list = [
    { id: 'a', category: 'memory' as const, text: 'A' },
    { id: 'b', category: 'question' as const, text: 'B' },
  ]
  expect(similarPrompt('a', Math.random, list).id).toBe('b')
})
