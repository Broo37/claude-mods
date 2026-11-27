import { expect, test } from 'bun:test'

import { DARK } from '../../rainbow-prompt/hooks/paint'
import { PREVIEWS } from '../src/mods/previews'
import { isCssColor, textOf } from '../src/mods/previews/cells'
import { rainbowPreview, SAMPLE } from '../src/mods/previews/rainbow-prompt'

// The Mod settings tab's rainbow-prompt preview: a sample prompt line painted
// by the mod's own decorationsOf with the Rainbow words option.

const line = (words: unknown) => {
  const rows = rainbowPreview.inline({ words }, 0, 0)
  expect(rows.length).toBe(1)
  return rows[0]!
}

// The colors of the letters of `word` where it first stands in the line.
const colorsOf = (words: unknown, word: string) => {
  const cells = line(words)
  const at = textOf(cells).toLowerCase().indexOf(word.toLowerCase())
  expect(at).toBeGreaterThanOrEqual(0)
  return cells.slice(at, at + word.length).map(([, color]) => color)
}

const rainbow = (word: string) => [...word].map((_, i) => DARK.rainbow[i % DARK.rainbow.length])

test('the defaults draw the sample prompt, ultrathink painted a color a letter', () => {
  const cells = line('ultrathink')
  expect(textOf(cells)).toBe(`> ${SAMPLE}`)
  expect(colorsOf('ultrathink', 'ultrathink')).toEqual(rainbow('ultrathink'))
})

test('the ticket, the path and the link take the mod’s colors', () => {
  expect(new Set(colorsOf('ultrathink', 'ABC-123'))).toEqual(new Set([DARK.ticket]))
  expect(new Set(colorsOf('ultrathink', 'src/app.ts'))).toEqual(new Set([DARK.path]))
  expect(new Set(colorsOf('ultrathink', 'https://example.com'))).toEqual(new Set([DARK.link]))
})

test('a word added to the option gets a color a letter', () => {
  expect(new Set(colorsOf('ultrathink', 'ticket')).size).toBe(1)
  expect(colorsOf('ultrathink, ticket', 'ticket')).toEqual(rainbow('ticket'))
})

test('a word the sample lacks is added to the line, painted', () => {
  expect(textOf(line('ultrathink')).includes('megathink')).toBe(false)
  const cells = line('ultrathink,megathink')
  expect(textOf(cells).endsWith(' megathink')).toBe(true)
  expect(colorsOf('ultrathink,megathink', 'megathink')).toEqual(rainbow('megathink'))
})

test('an empty option paints no word, as the mod reads it', () => {
  expect(new Set(colorsOf('', 'ultrathink')).size).toBe(1)
})

test('a value that is not text falls back to ultrathink, as wordsIn does', () => {
  expect(colorsOf(undefined, 'ultrathink')).toEqual(rainbow('ultrathink'))
  expect(colorsOf(7, 'ultrathink')).toEqual(rainbow('ultrathink'))
})

test('every cell is one character in a CSS color; painted words are bold', () => {
  for (const words of ['ultrathink', 'a, b ,c', '', undefined]) {
    for (const [char, color, look] of line(words)) {
      expect([...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(char)].length).toBe(1)
      expect(isCssColor(color)).toBe(true)
      if (look?.background !== undefined) expect(isCssColor(look.background)).toBe(true)
    }
  }
  const [, , look] = line('ultrathink')[2]!
  expect(look?.bold).toBe(true)
})

test('inline only, still, keyed by mod name and reading the words option', () => {
  expect(PREVIEWS.get('rainbow-prompt')).toBe(rainbowPreview)
  expect(rainbowPreview.bigger).toBeUndefined()
  expect(rainbowPreview.options).toEqual(['words'])
  expect(rainbowPreview.frameMs({})).toBeNull()
})

test('an emoji or a combining accent among the words gives cells, a grapheme each, and ultrathink stays painted', () => {
  // The mod counts its paints in UTF-16 code units: 🧪 is two of them, é (e + U+0301) one cell of two code points.
  for (const words of ['🧪,ultrathink', 'café, ultrathink', 'ultrathink,🧪 lab']) {
    const cells = line(words)
    const segments = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(textOf(cells))].map(s => s.segment)
    expect(cells.map(([char]) => char)).toEqual(segments)
    for (const [, color] of cells) expect(isCssColor(color)).toBe(true)
    expect(colorsOf(words, 'ultrathink')).toEqual(rainbow('ultrathink'))
  }
  const cells = line('🧪,ultrathink')
  const flask = cells.find(([char]) => char === '🧪')
  expect(flask?.[1]).toBe(DARK.rainbow[0])
  const accent = line('café').find(([char]) => char === 'é')
  expect(accent?.[1]).toBe(DARK.rainbow[3])
})

test('a word found only inside the link or a secret is added standalone, painted', () => {
  // "example" stands in https://example.com, which the mod paints as a link alone.
  const cells = line('ultrathink,example')
  expect(textOf(cells).endsWith(' example')).toBe(true)
  expect(cells.slice(-'example'.length).map(([, color]) => color)).toEqual(rainbow('example'))
  // "https" too; a word painted where it stands is not added again.
  expect(textOf(line('ultrathink,https')).endsWith(' https')).toBe(true)
  expect(textOf(line('ultrathink,ticket'))).toBe(`> ${SAMPLE}`)
})
