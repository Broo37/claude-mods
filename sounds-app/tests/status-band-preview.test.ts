import { expect, test } from 'bun:test'

import { FRAME_MS } from '../../status-band/hooks/glint'
import { linesOf } from '../../status-band/hooks/layout'
import type { Size } from '../../status-band/hooks/layout'
import { PREVIEWS } from '../src/mods/previews'
import type { Rows } from '../src/mods/previews/cells'
import { isCssColor, textOf } from '../src/mods/previews/cells'
import { sampleView } from '../src/mods/previews/sample'
import { statusBandPreview } from '../src/mods/previews/status-band'

// The Mod settings tab's status-band preview: the band status-band's own
// linesOf draws from a sample View, by a fake prompt row.

const NOW = Date.UTC(2026, 10, 27, 9, 30)
const SIZES: Size[] = ['xsmall', 'small', 'medium', 'large', 'xlarge']
const bigger = (values: Record<string, unknown>, ms = 0) => statusBandPreview.bigger!.at(values, ms, NOW)
const inline = (values: Record<string, unknown>, ms = 0) => statusBandPreview.inline(values, ms, NOW)
const isPrompt = (row: Rows[number]) => textOf(row).startsWith('> ')
const same = (a: Rows, b: Rows) => JSON.stringify(a) === JSON.stringify(b)

test('the defaults draw an xlarge band above the prompt and a two-row strip', () => {
  const rows = bigger({})
  expect(rows.length).toBe(linesOf(sampleView(NOW), 'xlarge').length + 1)
  expect(isPrompt(rows.at(-1)!)).toBe(true)
  const strip = inline({})
  expect(strip.length).toBe(2)
  for (const row of strip) expect(row.length).toBeGreaterThan(0)
})

test('the sample: model, git branch, 42% context, 5H/7D limits and Codex 7D', () => {
  const text = bigger({ size: 'xlarge' }).map(textOf).join('\n')
  for (const part of ['Opus', '(main)', '42% used', '5H Limit', '7D Limit', 'Codex 7D']) expect(text).toContain(part)
})

test('each Size gives the band its own rows, as linesOf counts them', () => {
  const counts = SIZES.map(size => bigger({ size }).length - 1)
  expect(counts).toEqual(SIZES.map(size => linesOf(sampleView(NOW), size).length))
  expect(counts[0]).toBe(2)
  expect(counts[4]).toBeGreaterThan(counts[2]!)
  for (const size of SIZES) expect(inline({ size }).length).toBe(2)
})

test('Position puts the band above the prompt row, or below it after the mode pill', () => {
  for (const size of SIZES) {
    const above = bigger({ size, position: 'above' })
    expect(isPrompt(above.at(-1)!)).toBe(true)
    expect(above.slice(0, -1).some(isPrompt)).toBe(false)
    const below = bigger({ size, position: 'below' })
    expect(isPrompt(below[0]!)).toBe(true)
    expect(textOf(below[1]!).startsWith('⏸ manual mode on · ')).toBe(true)
    expect(below.length).toBe(above.length)
  }
  expect(isPrompt(inline({ position: 'above' })[1]!)).toBe(true)
  expect(isPrompt(inline({ position: 'below' })[0]!)).toBe(true)
})

test('Animate on sweeps a glint over the bars; off, the band is the same at any time', () => {
  const still = bigger({ animate: false }, 0)
  for (const ms of [FRAME_MS * 3, 1234, 99_999]) expect(same(bigger({ animate: false }, ms), still)).toBe(true)
  expect(statusBandPreview.frameMs({ animate: false })).toBeNull()
  expect(statusBandPreview.frameMs({ animate: true })).toBe(FRAME_MS)
  // Somewhere in its sweep the glint lightens a bar's blocks.
  const moved = [1, 3, 5, 8, 12].some(frame => !same(bigger({ animate: true }, frame * FRAME_MS), still))
  expect(moved).toBe(true)
  expect([1, 3, 5, 8, 12].some(frame => !same(inline({ animate: true }, frame * FRAME_MS), inline({ animate: false })))).toBe(true)
})

test('an unknown Size or Position falls back as the mod does (xlarge, above)', () => {
  expect(same(bigger({ size: 'huge', position: 'sideways', animate: false }), bigger({ size: 'xlarge', position: 'above', animate: false }))).toBe(true)
  expect(same(bigger({ size: 7, animate: false }), bigger({ animate: false }))).toBe(true)
})

test('the Status tab option is said in words', () => {
  expect(statusBandPreview.note({ tab: true }, NOW)).toContain('Status tab')
  expect(statusBandPreview.note({ tab: false }, NOW)).not.toBe(statusBandPreview.note({ tab: true }, NOW))
})

test('every cell is one grapheme in a CSS color, its ground too', () => {
  for (const size of SIZES) {
    for (const position of ['above', 'below']) {
      for (const [char, color, look] of [...bigger({ size, position }, 300), ...inline({ size, position }, 300)].flat()) {
        expect(char.length).toBeGreaterThan(0)
        expect(isCssColor(color)).toBe(true)
        if (look?.background !== undefined) expect(isCssColor(look.background)).toBe(true)
      }
    }
  }
})

test('keyed by mod name, reading its four options', () => {
  expect(PREVIEWS.get('status-band')).toBe(statusBandPreview)
  expect([...statusBandPreview.options].sort()).toEqual(['animate', 'position', 'size', 'tab'])
})
