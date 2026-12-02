import { PROMPTS } from '../prompts/prompts'
import {
  deleteAllEntries,
  deleteEntry,
  hasWriting,
  PURGE_AFTER_MS,
  purgeDeleted,
  requestPersistence,
  restoreEntries,
  discardIfEmpty,
  getEntry,
  latestUnfinished,
  wroteToPromptSince,
  listEntries,
  markFinished,
  newDraft,
  saveEntry,
} from './entries'

test('newDraft: prompted gets a random prompt, free gets none and starts hidden', () => {
  const now = new Date(2026, 10, 27, 10).getTime()
  const p = newDraft('prompted', now, 'id-1', () => 0.999)
  const last = PROMPTS[PROMPTS.length - 1]
  expect(p).toEqual({
    id: 'id-1', createdAt: now, updatedAt: now, text: '', mode: 'prompted',
    promptId: last.id, promptText: last.text, promptHidden: false, activeMs: 0,
  })
  expect(newDraft('prompted', now, 'id-2', () => 0).promptId).toBe(PROMPTS[0].id)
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

test('blank saved entries never show in history or as Continue', async () => {
  const a = newDraft('free', 1)
  await saveEntry({ ...a, text: 'real' }, 1)
  const b = newDraft('free', 2)
  await saveEntry({ ...b, text: 'x' }, 2)
  await saveEntry({ ...b, text: '  ' }, 3)
  expect((await listEntries()).map((e) => e.id)).toEqual([a.id])
  expect((await latestUnfinished())?.id).toBe(a.id)
})

test('saveEntry refuses to overwrite a row that changed since the caller last saw it', async () => {
  const d = newDraft('free', 1)
  expect(await saveEntry({ ...d, text: 'v1' }, 10, null)).toBe('saved')
  await saveEntry({ ...d, text: 'newer from another tab' }, 20)
  expect(await saveEntry({ ...d, text: 'stale' }, 30, 10)).toBe('conflict')
  expect((await getEntry(d.id))!.text).toBe('newer from another tab')
  expect(await saveEntry({ ...d, text: 'current' }, 40, 20)).toBe('saved')
  const other = newDraft('free', 1)
  await saveEntry({ ...other, text: 'exists' }, 5)
  expect(await saveEntry({ ...other, text: 'expected no row' }, 6, null)).toBe('conflict')
})

test('saving does not ask for persistent storage (no prompt mid-sentence)', async () => {
  const persist = vi.fn().mockResolvedValue(true)
  Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true })
  await saveEntry({ ...newDraft('free'), text: 'typing' })
  expect(persist).not.toHaveBeenCalled()
})

test('deleteAllEntries returns the ids, and restoreEntries brings them back', async () => {
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'one' }, 10)
  await saveEntry({ ...newDraft('free', 2, 'b'), text: 'two' }, 10)
  await saveEntry({ ...newDraft('free', 3, 'c'), text: 'gone already' }, 10)
  await deleteEntry('c', 15)
  const ids = await deleteAllEntries(20)
  expect(ids.sort()).toEqual(['a', 'b'])
  expect(await listEntries()).toEqual([])
  await restoreEntries([...ids, 'c-missing'], 30)
  const back = await listEntries()
  expect(back.map((e) => e.id).sort()).toEqual(['a', 'b'])
  expect(back.every((e) => e.deletedAt === undefined && e.updatedAt === 30)).toBe(true)
  expect((await getEntry('c'))?.deletedAt).toBe(15)
})

test('purgeDeleted wipes the text of entries deleted over 30 days ago, keeping the tombstone', async () => {
  const day = 24 * 60 * 60 * 1000
  const now = 100 * day
  await saveEntry({ ...newDraft('free', 1, 'old'), text: 'old secret' }, 10)
  await saveEntry({ ...newDraft('free', 1, 'recent'), text: 'recent' }, 10)
  await saveEntry({ ...newDraft('free', 1, 'kept'), text: 'kept' }, 10)
  await deleteEntry('old', now - PURGE_AFTER_MS - 1)
  await deleteEntry('recent', now - PURGE_AFTER_MS + day)
  expect(await purgeDeleted(now)).toBe(1)
  expect(await getEntry('old')).toMatchObject({ text: '', deletedAt: now - PURGE_AFTER_MS - 1, updatedAt: now - PURGE_AFTER_MS - 1 })
  expect((await getEntry('recent'))?.text).toBe('recent')
  expect((await getEntry('kept'))?.text).toBe('kept')
  expect(await purgeDeleted(now)).toBe(0)
})

test('requestPersistence asks the browser once per page load', async () => {
  const persist = vi.fn().mockResolvedValue(true)
  Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true })
  await requestPersistence()
  await requestPersistence()
  expect(persist).toHaveBeenCalledTimes(1)
})

test('hasWriting ignores blank and deleted entries', async () => {
  expect(await hasWriting()).toBe(false)
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'x' }, 10)
  await deleteEntry('a', 20)
  expect(await hasWriting()).toBe(false)
  await saveEntry({ ...newDraft('free', 1, 'b'), text: 'y' }, 10)
  expect(await hasWriting()).toBe(true)
})

test('newDraft: a prompted entry can start with a chosen prompt; an unknown id falls back to random', () => {
  const chosen = PROMPTS[3]
  expect(newDraft('prompted', 1, 'a', () => 0, chosen.id)).toMatchObject({ promptId: chosen.id, promptText: chosen.text })
  expect(newDraft('prompted', 1, 'b', () => 0, 'no-such-prompt').promptId).toBe(PROMPTS[0].id)
  expect(newDraft('free', 1, 'c', () => 0, chosen.id).promptId).toBeUndefined()
})

test('wroteToPromptSince: only kept, non-empty writing to that prompt since then counts', async () => {
  const p = PROMPTS[3].id
  expect(await wroteToPromptSince(p, 100)).toBe(false)
  await saveEntry({ ...newDraft('prompted', 50, 'old', Math.random, p), text: 'yesterday' }, 50)
  await saveEntry({ ...newDraft('prompted', 150, 'other', () => 0), text: 'other prompt' }, 150)
  await saveEntry({ ...newDraft('prompted', 150, 'empty', Math.random, p), text: '  ' }, 150)
  expect(await wroteToPromptSince(p, 100)).toBe(false)
  await saveEntry({ ...newDraft('prompted', 150, 'today', Math.random, p), text: 'today' }, 150)
  expect(await wroteToPromptSince(p, 100)).toBe(true)
  await deleteEntry('today', 200)
  expect(await wroteToPromptSince(p, 100)).toBe(false)
})

test('saveEntry stamps editedAt only when the text changes', async () => {
  const d = newDraft('free', 1, 'e')
  await saveEntry({ ...d, text: 'a' }, 10)
  expect((await getEntry('e'))!.editedAt).toBe(10)
  await saveEntry({ ...d, text: 'a', promptHidden: false }, 20)
  expect((await getEntry('e'))!.editedAt).toBe(10)
  await saveEntry({ ...d, text: 'ab' }, 30)
  expect((await getEntry('e'))!.editedAt).toBe(30)
})
