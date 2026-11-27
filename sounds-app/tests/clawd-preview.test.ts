import { expect, test } from 'bun:test'

import { FRAME_MS } from '../../clawd-mods/hooks/clawd-cells'
import { moonGlyph, moonPhase, SUN_GLYPH } from '../../clawd-mods/hooks/sky'
import { PREVIEWS } from '../src/mods/previews'
import type { Rows } from '../src/mods/previews/cells'
import { isCssColor, textOf } from '../src/mods/previews/cells'
import { BODY, clawdPreview } from '../src/mods/previews/clawd-mods'

// The Mod settings tab's clawd-mods preview: Clawd as clawd-mods' own cell
// functions draw him, under his sky for the local clock, above a fake prompt.

const at = (hour: number) => new Date(2026, 10, 27, hour, 0).getTime()
const NOON = at(12)
const NIGHT = at(23)
const bigger = (values: Record<string, unknown>, ms = 0, now = NOON) => clawdPreview.bigger!.at(values, ms, now)
const inline = (values: Record<string, unknown>, ms = 0, now = NOON) => clawdPreview.inline(values, ms, now)
const hasClawd = (rows: Rows) => rows.flat().some(([, color, look]) => color === BODY || look?.background === BODY)
const isPrompt = (row: Rows[number]) => textOf(row).startsWith('> ')
// Over his first seconds (an entrance may start off the yard), Clawd shows.
const TIMES = [0, 600, 1200, 2400, 4800, 9000]

test('the defaults: the sky row, Clawd in three rows, then the prompt', () => {
  const rows = bigger({})
  expect(rows.length).toBe(5)
  expect(isPrompt(rows[4]!)).toBe(true)
  expect(TIMES.some(ms => hasClawd(bigger({}, ms)))).toBe(true)
  const strip = inline({})
  expect(strip.length).toBe(2)
})

test('by day the sun is in the sky row; at night the moon in its phase', () => {
  expect(textOf(bigger({}, 0, NOON)[0]!)).toContain(SUN_GLYPH)
  const night = textOf(bigger({}, 0, NIGHT)[0]!)
  expect(night).not.toContain(SUN_GLYPH)
  expect(night).toContain(moonGlyph(moonPhase(NIGHT)))
})

test('Sky off removes the sky row', () => {
  const rows = bigger({ sky: false })
  expect(rows.length).toBe(4)
  for (const row of rows) expect(textOf(row)).not.toContain(SUN_GLYPH)
  expect(textOf(inline({ sky: false })[0]!)).not.toContain(SUN_GLYPH)
  expect(textOf(inline({ sky: true })[0]!)).toContain(SUN_GLYPH)
})

test('Band off removes Clawd: the prompt alone, and a note that /clawd still works', () => {
  for (const ms of TIMES) {
    expect(hasClawd(bigger({ band: false }, ms))).toBe(false)
    expect(hasClawd(inline({ band: false }, ms))).toBe(false)
  }
  expect(bigger({ band: false }).length).toBe(1)
  expect(clawdPreview.note({ band: false }, NOON)).toContain('/clawd')
})

test('City names the place in the sample; empty, the place found from the internet address', () => {
  expect(clawdPreview.note({ city: 'Bandung' }, NOON)).toContain('Bandung')
  expect(clawdPreview.note({ city: '  ' }, NOON)).toContain('internet address')
  expect(clawdPreview.note({}, NOON)).toContain('internet address')
})

test('he moves: the picture changes over time, the same for the same moment', () => {
  const frames = TIMES.map(ms => JSON.stringify(bigger({ sky: false }, ms)))
  expect(new Set(frames).size).toBeGreaterThan(1)
  expect(JSON.stringify(bigger({ sky: false }, 4800))).toBe(frames[4]!)
  expect(JSON.stringify(bigger({ sky: false }, 600))).toBe(frames[1]!)
  expect(clawdPreview.frameMs({})).toBe(FRAME_MS)
})

test('values that are not booleans fall back as the mod reads them (on)', () => {
  expect(bigger({ band: 'no', sky: 0 }).length).toBe(5)
})

test('every cell is one grapheme in a CSS color, its ground too', () => {
  for (const values of [{}, { sky: false }, { band: false }]) {
    for (const ms of TIMES) {
      for (const [char, color, look] of [...bigger(values, ms, NIGHT), ...inline(values, ms)].flat()) {
        expect(char.length).toBeGreaterThan(0)
        expect(isCssColor(color)).toBe(true)
        if (look?.background !== undefined) expect(isCssColor(look.background)).toBe(true)
      }
    }
  }
})

test('keyed by mod name, reading its three options', () => {
  expect(PREVIEWS.get('clawd-mods')).toBe(clawdPreview)
  expect([...clawdPreview.options].sort()).toEqual(['band', 'city', 'sky'])
})
