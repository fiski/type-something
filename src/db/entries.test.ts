import { promptOfTheDay } from '../prompts/prompts'
import {
  deleteEntry,
  discardIfEmpty,
  getEntry,
  latestUnfinished,
  listEntries,
  markFinished,
  newDraft,
  saveEntry,
} from './entries'

test('newDraft: prompted gets the day prompt, free gets none and starts hidden', () => {
  const now = new Date(2026, 10, 27, 10).getTime()
  const p = newDraft('prompted', now, 'id-1')
  const day = promptOfTheDay(new Date(now))
  expect(p).toEqual({
    id: 'id-1', createdAt: now, updatedAt: now, text: '', mode: 'prompted',
    promptId: day.id, promptText: day.text, promptHidden: false, activeMs: 0,
  })
  const f = newDraft('free', now)
  expect(f.id).toMatch(/^[0-9a-f-]{36}$/)
  expect(f).toMatchObject({ mode: 'free', promptHidden: true, text: '' })
  expect(f.promptId).toBeUndefined()
})

test('blank draft is not persisted', async () => {
  const d = newDraft('free')
  expect(await saveEntry({ ...d, text: '  \n' })).toBe('skipped')
  expect(await getEntry(d.id)).toBeUndefined()
})

test('save persists and bumps updatedAt', async () => {
  const d = newDraft('prompted', 1)
  expect(await saveEntry({ ...d, text: 'hi' }, 50)).toBe('saved')
  const saved = await getEntry(d.id)
  expect(saved).toMatchObject({ text: 'hi', createdAt: 1, updatedAt: 50, mode: 'prompted', promptHidden: false })
  expect(saved!.promptText).toBeTruthy()
})

test('once persisted, an emptied entry still saves (no mid-edit delete)', async () => {
  const d = newDraft('free')
  await saveEntry({ ...d, text: 'x' })
  expect(await saveEntry({ ...d, text: '' })).toBe('saved')
  const saved = await getEntry(d.id)
  expect(saved!.text).toBe('')
  expect(saved!.deletedAt).toBeUndefined()
})

test('discardIfEmpty tombstones empty persisted entries only', async () => {
  const a = newDraft('free')
  await saveEntry({ ...a, text: 'x' })
  await saveEntry({ ...a, text: '' })
  await discardIfEmpty(a.id, 9)
  const b = newDraft('free')
  await saveEntry({ ...b, text: 'keep' })
  await discardIfEmpty(b.id)
  await discardIfEmpty('never-saved')
  expect((await getEntry(a.id))!.deletedAt).toBe(9)
  expect((await getEntry(b.id))!.deletedAt).toBeUndefined()
  expect(await getEntry('never-saved')).toBeUndefined()
})

test('listEntries hides tombstones, newest first', async () => {
  for (const [id, t] of [['one', 1], ['two', 2], ['three', 3]] as const) {
    await saveEntry({ ...newDraft('free', t, id), text: id }, t)
  }
  await deleteEntry('two', 10)
  expect((await listEntries()).map((e) => e.id)).toEqual(['three', 'one'])
  expect((await getEntry('two'))!.deletedAt).toBe(10)
})

test('latestUnfinished returns the most recently updated entry only if it is unfinished', async () => {
  expect(await latestUnfinished()).toBeUndefined()
  const a = newDraft('free', 1)
  await saveEntry({ ...a, text: 'a' }, 1)
  expect((await latestUnfinished())!.id).toBe(a.id)
  await markFinished(a.id, 2)
  expect((await getEntry(a.id))!.finishedAt).toBe(2)
  expect(await latestUnfinished()).toBeUndefined()
})

test('latestUnfinished ignores tombstoned entries', async () => {
  const a = newDraft('free', 1)
  await saveEntry({ ...a, text: 'a' }, 1)
  const b = newDraft('free', 2)
  await saveEntry({ ...b, text: 'b' }, 2)
  await deleteEntry(b.id, 3)
  expect((await latestUnfinished())!.id).toBe(a.id)
})
