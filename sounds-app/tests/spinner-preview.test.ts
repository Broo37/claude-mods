import { expect, test } from 'bun:test'

import { EQUALIZER } from '../../spinner/hooks/equalizer'
import { LOOKS } from '../../spinner/hooks/looks'
import { RAINBOW } from '../../spinner/hooks/rainbow'
import { CLAUDE_ORANGE } from '../../spinner/hooks/strip'
import { PREVIEWS } from '../src/mods/previews'
import { previewAt, spinnerPreview, VERB } from '../src/mods/previews/spinner'

// The Mod settings tab's spinner preview: the cells the spinner mod would draw
// for a style that long into a turn, and the wording beside them.

const isHex = (c: string) => /^#[0-9a-f]{6}$/.test(c)
const orange = `#${CLAUDE_ORANGE.toString(16).padStart(6, '0')}`

test('every look gives cells, each one a character and a #rrggbb color', () => {
  expect(LOOKS.size).toBe(5)
  for (const style of LOOKS.keys()) {
    for (const ms of [0, 80, 1234, 99_999]) {
      const { cells } = previewAt(style, '', ms)
      expect(cells.length).toBeGreaterThan(0)
      for (const [char, color] of cells) {
        expect([...char].length).toBe(1)
        expect(isHex(color)).toBe(true)
      }
    }
  }
})

test('at elapsed 0 the cells are the look’s first frame', () => {
  for (const [style, look] of LOOKS) {
    expect(previewAt(style, '', 0).cells.map(([c]) => c).join('')).toBe(look.frames[0]!)
  }
})

test('the frame moves on with each frameMs, as the mod counts', () => {
  const look = LOOKS.get('comet')!
  expect(previewAt('comet', '', look.frameMs).cells.map(([c]) => c).join('')).toBe(look.frames[1]!)
})

test('a look without an ink (smiley) is all Claude orange', () => {
  expect(LOOKS.get('smiley')!.ink).toBeUndefined()
  for (const [char, color] of previewAt('smiley', '', 500).cells) {
    expect(char.length).toBe(1)
    expect(color).toBe(orange)
  }
})

test('a look with an ink colors each column as its ink does (rainbow)', () => {
  expect(RAINBOW.ink).toBeDefined()
  const cells = previewAt('rainbow', '', 0).cells
  expect(new Set(cells.map(([, c]) => c)).size).toBeGreaterThan(1)
  cells.forEach(([char, c], column) => expect(c).toBe(`#${RAINBOW.ink!(CLAUDE_ORANGE, char.codePointAt(0)!, column, 0).toString(16).padStart(6, '0')}`))
})

test('an unknown or missing style falls back as the mod’s lookOf does', () => {
  const first = EQUALIZER.frames[0]!
  for (const style of ['disco', undefined, 7, '']) expect(previewAt(style, '', 0).cells.map(([c]) => c).join('')).toBe(first)
})

test('the wording: the mod’s default when empty, the verb in place of {}', () => {
  expect(VERB).toBe('Thinking')
  expect(previewAt('pong', '', 0).text).toBe('Thinking...')
  expect(previewAt('pong', '   ', 0).text).toBe('Thinking...')
  expect(previewAt('pong', undefined, 0).text).toBe('Thinking...')
  expect(previewAt('pong', '{} hard…', 0).text).toBe('Thinking hard…')
  expect(previewAt('pong', 'Working', 0).text).toBe('Working')
})

test('the registry has a preview for spinner only, keyed by mod name', () => {
  expect([...PREVIEWS.keys()]).toEqual(['spinner'])
  expect(PREVIEWS.get('spinner')).toBe(spinnerPreview)
  expect(spinnerPreview.mod).toBe('spinner')
  expect(spinnerPreview.styles).toEqual([...LOOKS.keys()])
  expect(spinnerPreview.frameMs('rainbow')).toBe(RAINBOW.frameMs)
  expect(spinnerPreview.frameMs('nope')).toBe(EQUALIZER.frameMs)
  expect(spinnerPreview.options).toEqual({ style: 'style', format: 'format' })
  expect(spinnerPreview.textColor).toBe(orange)
})
