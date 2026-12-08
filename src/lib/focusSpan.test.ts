import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { focusSpan } from './focusSpan'

// Inputs capitalise sentences: ICU's Segmenter won't split before a lowercase letter.
describe.each([
  ['with Segmenter', false],
  ['without Segmenter', true],
])('focusSpan %s', (_name, stub) => {
  beforeEach(() => {
    if (stub) vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('finds the sentence around the caret', () => {
    expect(focusSpan('One. Two. Three.', 7, 7, 'sentence')).toEqual({ start: 5, end: 10 })
  })
  it('uses the last sentence at the end of text', () => {
    expect(focusSpan('One. Two. Three.', 16, 16, 'sentence')).toEqual({ start: 10, end: 16 })
  })
  it('keeps the finished sentence bright until the next one starts', () => {
    expect(focusSpan('One. ', 5, 5, 'sentence')).toEqual({ start: 0, end: 5 })
    expect(focusSpan('One. Two', 8, 8, 'sentence')).toEqual({ start: 5, end: 8 })
    expect(focusSpan('One.', 4, 4, 'sentence')).toEqual({ start: 0, end: 4 })
  })
  it('is empty on a new empty paragraph after a sentence', () => {
    expect(focusSpan('One. \n', 6, 6, 'sentence')).toEqual({ start: 6, end: 6 })
  })
  it('trail keeps the last four characters before the caret', () => {
    expect(focusSpan('Hello there', 11, 11, 'trail')).toEqual({ start: 7, end: 11 })
    expect(focusSpan('Hi', 2, 2, 'trail')).toEqual({ start: 0, end: 2 })
    expect(focusSpan('Hello there', 5, 8, 'trail')).toEqual({ start: 1, end: 8 })
  })
  it('pixel keeps the same few characters readable as trail', () => {
    expect(focusSpan('Hello there', 11, 11, 'pixel')).toEqual({ start: 7, end: 11 })
  })
  it('trail never splits an emoji in two', () => {
    // '😀' is two UTF-16 units: four back from the end lands on its second half.
    expect(focusSpan('a😀bcd', 6, 6, 'trail')).toEqual({ start: 1, end: 6 })
  })
  it('handles empty text', () => {
    expect(focusSpan('', 0, 0, 'sentence')).toEqual({ start: 0, end: 0 })
  })
  it('limits sentences to the paragraph', () => {
    expect(focusSpan('A. B.\nC. D.', 8, 8, 'sentence')).toEqual({ start: 6, end: 9 })
  })
  it('finds the paragraph', () => {
    expect(focusSpan('A. B.\nC. D.', 8, 8, 'paragraph')).toEqual({ start: 6, end: 11 })
    expect(focusSpan('A. B.\nC. D.', 5, 5, 'paragraph')).toEqual({ start: 0, end: 5 })
  })
  it('is empty on a blank line', () => {
    expect(focusSpan('a. b.\n\nc.', 6, 6, 'paragraph')).toEqual({ start: 6, end: 6 })
  })
  it('spans a selection', () => {
    expect(focusSpan('A. B.\nC. D.', 1, 8, 'sentence')).toEqual({ start: 0, end: 9 })
  })
  it('keeps closing quotes with the sentence', () => {
    expect(focusSpan('He said "Hi." Then left.', 16, 16, 'sentence')).toEqual({ start: 14, end: 24 })
  })
})
