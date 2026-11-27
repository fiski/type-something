import { ImportError, buildExport, exportAll, importFromText, mergeEntries, parseExport } from './backup'
import { db, type Entry } from './db'
import { listEntries, newDraft, saveEntry } from './entries'

const e = (over: Partial<Entry> = {}): Entry => ({
  id: 'x', createdAt: 1, updatedAt: 1, text: 'hello', mode: 'free', promptHidden: true, activeMs: 0, ...over,
})

test('export excludes tombstones', () => {
  expect(buildExport([e({ id: 'a' }), e({ id: 'b', deletedAt: 5 })], 7)).toEqual({
    app: 'type-something', version: 1, exportedAt: 7, entries: [e({ id: 'a' })],
  })
})

test('merge: newer wins, older ignored, unknown added', () => {
  const local = [e({ id: 'a', updatedAt: 5 }), e({ id: 'b', updatedAt: 5 })]
  const incoming = [e({ id: 'a', updatedAt: 9 }), e({ id: 'b', updatedAt: 1 }), e({ id: 'c', updatedAt: 1 })]
  expect(mergeEntries(local, incoming).map((x) => x.id).sort()).toEqual(['a', 'c'])
})

test('merge: equal updatedAt keeps the local copy', () => {
  expect(mergeEntries([e({ id: 'a', updatedAt: 5 })], [e({ id: 'a', updatedAt: 5, text: 'other' })])).toEqual([])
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
])('rejects %s', (s) => {
  expect(() => parseExport(s)).toThrow(ImportError)
  expect(() => parseExport(s)).toThrow("This file isn't a type something backup.")
})

test('accepts a valid file', () => {
  const file = buildExport([e({ id: 'a', promptId: 'p', promptText: 'P', finishedAt: 3 })], 7)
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
  expect(filename).toBe('type-something-2026-11-27.json')
  const text = await blob.text()
  await db.entries.clear()
  expect(await importFromText(text)).toEqual({ added: 2, updated: 0 })
  expect((await listEntries()).map((x) => x.text)).toEqual(['second', 'first'])
})

test('import counts updates and respects local tombstones that are newer', async () => {
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'old' }, 1)
  await saveEntry({ ...newDraft('free', 1, 'b'), text: 'gone' }, 1)
  await db.entries.update('b', { deletedAt: 50, updatedAt: 50 })
  const file = buildExport([e({ id: 'a', text: 'new', updatedAt: 10 }), e({ id: 'b', text: 'back?', updatedAt: 10 })], 11)
  expect(await importFromText(JSON.stringify(file))).toEqual({ added: 0, updated: 1 })
  expect((await listEntries()).map((x) => x.text)).toEqual(['new'])
})
