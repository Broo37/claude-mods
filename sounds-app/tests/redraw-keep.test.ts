import { expect, test } from 'bun:test'

import { keepAcrossRedraw } from '../src/redraw-keep'
import type { FocusedField } from '../src/redraw-keep'

// What the Mod settings tab keeps when it draws its sections again after a
// staged edit: the open pop-up, and the field being typed in.

const field = (over: Partial<FocusedField> = {}): FocusedField => ({
  mod: 'spinner',
  option: 'format',
  kind: 'text',
  value: '{} hard',
  drawn: '{}',
  selection: [4, 7],
  ...over,
})

test('nothing open and nothing focused: nothing to keep', () => {
  expect(keepAcrossRedraw({ popup: null, field: null })).toEqual({ reopen: null, field: null })
})

test('an open pop-up is opened again after the redraw', () => {
  expect(keepAcrossRedraw({ popup: 'deck', field: null })).toEqual({ reopen: 'deck', field: null })
})

test('a text field with unstaged typing keeps its value, its caret and the focus', () => {
  expect(keepAcrossRedraw({ popup: null, field: field() })).toEqual({
    reopen: null,
    field: { mod: 'spinner', option: 'format', value: '{} hard', selection: [4, 7] },
  })
})

test('a number field with unstaged typing keeps its value and the focus (it has no caret to read)', () => {
  const kept = keepAcrossRedraw({ popup: null, field: field({ option: 'size', kind: 'number', value: '12', drawn: '3', selection: null }) })
  expect(kept.field).toEqual({ mod: 'spinner', option: 'size', value: '12', selection: null })
})

test('a field as it was drawn gets the focus and its caret back, its value the redraw’s', () => {
  expect(keepAcrossRedraw({ popup: null, field: field({ value: '{}', drawn: '{}', selection: [1, 1] }) }).field).toEqual({
    mod: 'spinner',
    option: 'format',
    value: null,
    selection: [1, 1],
  })
})

test('a focused switch or list gets the focus back; its value is the redraw’s', () => {
  for (const kind of ['other'] as const) {
    expect(keepAcrossRedraw({ popup: null, field: field({ kind, value: 'on', drawn: 'off', selection: null }) }).field).toEqual({
      mod: 'spinner',
      option: 'format',
      value: null,
      selection: null,
    })
  }
})

test('with a pop-up open the pop-up wins: the page behind it takes no focus', () => {
  expect(keepAcrossRedraw({ popup: 'spinner', field: field() })).toEqual({ reopen: 'spinner', field: null })
})
