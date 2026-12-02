import { ImportError, buildExport, exportAll, importFromText, mergeEntries, parseExport } from './backup'
import { db, type Entry } from './db'
import { getEntry, listEntries, newDraft, saveEntry } from './entries'

const e = (over: Partial<Entry> = {}): Entry => ({
  id: 'x', createdAt: 1, updatedAt: 1, text: 'hello', mode: 'free', promptHidden: true, activeMs: 0, ...over,
})

test('export excludes tombstones', () => {
  expect(buildExport([e({ id: 'a' }), e({ id: 'b', deletedAt: 5 })], 7)).toEqual({
    app: 'type-something', version: 1, exportedAt: 7, entries: [e({ id: 'a' })],
  })
})

const ids = (rows: Entry[]) => rows.map((x) => x.id).sort()
let n = 0
const newId = () => `copy-${++n}`
beforeEach(() => {
  n = 0
})

test('merge: unknown added, older ignored, a newer copy that carries on the text replaces ours', () => {
  const local = [e({ id: 'a', updatedAt: 5, text: 'hello' }), e({ id: 'b', updatedAt: 5 })]
  const incoming = [e({ id: 'a', updatedAt: 9, text: 'hello there' }), e({ id: 'b', updatedAt: 1, text: 'old' }), e({ id: 'c' })]
  const result = mergeEntries(local, incoming, newId)
  expect(ids(result.added)).toEqual(['c'])
  expect(result.updated).toEqual([e({ id: 'a', updatedAt: 9, text: 'hello there' })])
  expect(result.copies).toEqual([])
})

test('merge: equal updatedAt keeps the local copy', () => {
  expect(mergeEntries([e({ id: 'a', updatedAt: 5 })], [e({ id: 'a', updatedAt: 5, text: 'other' })], newId)).toEqual({
    added: [], updated: [], copies: [],
  })
})

test('merge: a newer copy with the same text replaces ours (only its details differ)', () => {
  const incoming = e({ id: 'a', updatedAt: 9, finishedAt: 9 })
  expect(mergeEntries([e({ id: 'a', updatedAt: 5 })], [incoming], newId).updated).toEqual([incoming])
})

test('merge: a "newer" copy that does not carry on our text never replaces it; both are kept', () => {
  // A backup from a device whose clock ran ahead: its timestamp says newer, but ours has text it lacks.
  const local = [e({ id: 'a', updatedAt: 5, text: 'written here later' })]
  const incoming = [e({ id: 'a', createdAt: 2, updatedAt: 9, text: 'written there' })]
  const result = mergeEntries(local, incoming, newId)
  expect(result.updated).toEqual([])
  expect(result.copies).toEqual([e({ id: 'copy-1', createdAt: 2, updatedAt: 9, text: 'written there' })])
})

test('merge: the kept copy is not added again on a second import of the same file', () => {
  const local = [e({ id: 'a', updatedAt: 5, text: 'mine' }), e({ id: 'copy-0', updatedAt: 9, text: 'theirs' })]
  expect(mergeEntries(local, [e({ id: 'a', updatedAt: 9, text: 'theirs' })], newId).copies).toEqual([])
})

test('merge: a deleted entry comes back from a newer backup, and stays deleted if deleted after it', () => {
  const local = [e({ id: 'a', updatedAt: 5, deletedAt: 5, text: '' }), e({ id: 'b', updatedAt: 50, deletedAt: 50 })]
  const incoming = [e({ id: 'a', updatedAt: 9, text: 'back' }), e({ id: 'b', updatedAt: 10, text: 'gone' })]
  const result = mergeEntries(local, incoming, newId)
  expect(ids(result.updated)).toEqual(['a'])
  expect(result.copies).toEqual([])
})

test.each([
  'not json',
  '{}',
  'null',
  '{"app":"other","version":1,"entries":[]}',
  '{"app":"type-something","version":2,"entries":[]}',
  '{"app":"type-something","version":1,"entries":{}}',
  '{"app":"type-something","version":1,"entries":[{"id":1}]}',
  '{"app":"type-something","version":1,"entries":[{"id":"a","createdAt":1,"updatedAt":1,"text":"t","mode":"weird","promptHidden":true,"activeMs":0}]}',
  '{"app":"type-something","version":1,"exportedAt":1,"entries":[{"id":"a","createdAt":1,"updatedAt":1,"text":"t","mode":"free","promptHidden":true,"activeMs":0,"editedAt":"2"}]}',
])('rejects %s', (s) => {
  expect(() => parseExport(s)).toThrow(ImportError)
  expect(() => parseExport(s)).toThrow("This file isn't a scribodie backup.")
})

test('accepts a valid file', () => {
  const file = buildExport([e({ id: 'a', promptId: 'p', promptText: 'P', finishedAt: 3, editedAt: 2 })], 7)
  expect(parseExport(JSON.stringify(file))).toEqual(file)
})

test('import with a bad file leaves the db unchanged', async () => {
  await saveEntry({ ...newDraft('free'), text: 'mine' })
  await expect(importFromText('{}')).rejects.toThrow(ImportError)
  expect(await listEntries()).toHaveLength(1)
})

test('round trip', async () => {
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'first' }, 1)
  await saveEntry({ ...newDraft('prompted', 2, 'b'), text: 'second' }, 2)
  const { filename, blob } = await exportAll(new Date(2026, 10, 27, 12).getTime())
  expect(filename).toBe('scribodie-2026-11-27.json')
  const text = await blob.text()
  await db.entries.clear()
  expect(await importFromText(text)).toEqual({ added: 2, updated: 0, keptBoth: 0 })
  expect((await listEntries()).map((x) => x.text)).toEqual(['second', 'first'])
})

test('import counts updates and respects local tombstones that are newer', async () => {
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'old' }, 1)
  await saveEntry({ ...newDraft('free', 1, 'b'), text: 'gone' }, 1)
  await db.entries.update('b', { deletedAt: 50, updatedAt: 50 })
  const file = buildExport([e({ id: 'a', text: 'old and new', updatedAt: 10 }), e({ id: 'b', text: 'back?', updatedAt: 10 })], 11)
  expect(await importFromText(JSON.stringify(file))).toEqual({ added: 0, updated: 1, keptBoth: 0 })
  expect((await listEntries()).map((x) => x.text)).toEqual(['old and new'])
})

test('import keeps both versions when a backup would overwrite text written here', async () => {
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'written here' }, 5)
  const file = JSON.stringify(buildExport([e({ id: 'a', text: 'written there', updatedAt: 10 })], 11))
  expect(await importFromText(file)).toEqual({ added: 0, updated: 0, keptBoth: 1 })
  expect((await getEntry('a'))?.text).toBe('written here')
  expect((await listEntries()).map((x) => x.text).sort()).toEqual(['written here', 'written there'])
  // Importing the same file again changes nothing.
  expect(await importFromText(file)).toEqual({ added: 0, updated: 0, keptBoth: 0 })
  expect(await listEntries()).toHaveLength(2)
})
