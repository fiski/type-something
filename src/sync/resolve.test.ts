import type { Entry } from '../db/db'
import { resolve } from './resolve'

const e = (over: Partial<Entry> = {}): Entry => ({
  id: 'x', createdAt: 1, updatedAt: 1, text: 'hello', mode: 'free', promptHidden: true, activeMs: 0, ...over,
})
const newId = () => 'copy-1'

test.each([
  ['same text, remote has all the details', e({ finishedAt: 3, activeMs: 5 }), e({ finishedAt: 4, activeMs: 5 }), 'take-remote'],
  ['same text, local finished later', e({ finishedAt: 5 }), e({ finishedAt: 4 }), 'keep-local'],
  ['same text, local finished, remote never', e({ finishedAt: 5 }), e(), 'keep-local'],
  ['same text, local wrote for longer', e({ activeMs: 9 }), e({ activeMs: 5 }), 'keep-local'],
  ['local carried on the text', e({ text: 'hello there' }), e({ text: 'hello' }), 'keep-local'],
  ['remote carried on the text', e({ text: 'hello' }), e({ text: 'hello there' }), 'take-remote'],
  ['local deleted, remote edited', e({ deletedAt: 5 }), e({ text: 'other' }), 'take-remote'],
  ['local live, remote deleted', e(), e({ deletedAt: 5, text: 'other' }), 'keep-local'],
  ['both deleted', e({ deletedAt: 5 }), e({ deletedAt: 6 }), 'take-remote'],
] as const)('%s', (_name, local, remote, kind) => {
  expect(resolve(local, remote, newId).kind).toBe(kind)
})

test('diverged text keeps both: local text goes under a new id', () => {
  const local = e({ text: 'written here', deletedAt: undefined })
  const result = resolve(local, e({ text: 'written there' }), newId)
  expect(result.kind).toBe('keep-both')
  if (result.kind !== 'keep-both') return
  expect(result.copy).toEqual(e({ id: 'copy-1', text: 'written here' }))
  expect('deletedAt' in result.copy).toBe(false)
})

test.each([-1000000, 1000000])('updatedAt is ignored (local offset %i)', (offset) => {
  const at = (text: string) => e({ text, updatedAt: 1000 + offset })
  const remote = (text: string) => e({ text, updatedAt: 1000 })
  expect(resolve(at('hello there'), remote('hello'), newId).kind).toBe('keep-local')
  expect(resolve(at('hello'), remote('hello there'), newId).kind).toBe('take-remote')
  expect(resolve(at('written here'), remote('written there'), newId).kind).toBe('keep-both')
})
