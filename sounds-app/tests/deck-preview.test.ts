import { expect, test } from 'bun:test'

import { INK, PANELS } from '../../deck/hooks/frame'
import { STEP_MS, trackCells } from '../../deck/hooks/train'
import { PREVIEWS } from '../src/mods/previews'
import type { Rows } from '../src/mods/previews/cells'
import { isCssColor, textOf } from '../src/mods/previews/cells'
import { deckPreview, samplePanels, THEME, trackLabel } from '../src/mods/previews/deck'

// The Mod settings tab's deck preview: the Deck's side pane as deck's own
// frame.ts lays it out, over sample panels each lent by its mod's own builder.

const NOW = Date.UTC(2026, 10, 27, 9, 30)
const bigger = (values: Record<string, unknown>, ms = 0) => deckPreview.bigger!.at(values, ms, NOW)
const inline = (values: Record<string, unknown>, ms = 0) => deckPreview.inline(values, ms, NOW)
const same = (a: Rows, b: Rows) => JSON.stringify(a) === JSON.stringify(b)
// The tracks' labels, in the order the pane draws them.
const tracks = (rows: Rows) =>
  rows
    .map(textOf)
    // A train on the rule reads as the rule under it.
    .map(text => /^ {2}━━ (.+?) ━/.exec(text.replace(/^( {2}[━●•]+)/, run => run.replace(/[●•]/g, '━')))?.[1])
    .filter((label): label is string => label !== undefined)
const labelOf = (id: string) => trackLabel(samplePanels(NOW, 0).find(panel => panel.id === id)!)
// A track cuts a label it has no room for, ending it in '…', as the Deck does.
const isLabel = (drawn: string, label: string) => (drawn.endsWith('…') ? label.startsWith(drawn.slice(0, -1)) : drawn === label)
const inOrder = (drawn: string[], ids: string[]) => drawn.length === ids.length && ids.every((id, i) => isLabel(drawn[i]!, labelOf(id)))
// The train: its head, in the train's ink (the sessions panel has a ● of its own).
const hasTrain = (rows: Rows) => rows.flat().some(([char, color]) => char === '●' && color === THEME.warning)

test('the defaults draw the pane: its header, then every panel under its track', () => {
  const rows = bigger({})
  expect(textOf(rows[0]!)).toContain('DECK')
  expect(inOrder(tracks(rows), [...PANELS])).toBe(true)
  const strip = inline({})
  expect(strip.length).toBe(2)
  expect(textOf(strip[0]!)).toContain('DECK')
})

test('Panels sets which panels show and the order they are drawn in', () => {
  expect(inOrder(tracks(bigger({ panels: 'sessions, limits' })), ['sessions', 'limits'])).toBe(true)
  expect(inOrder(tracks(bigger({ panels: 'timeline,plan,limits' })), ['timeline', 'plan', 'limits'])).toBe(true)
  expect(inOrder(tracks(bigger({ panels: 'plan,limits' })), ['limits', 'plan'])).toBe(false)
  // The strip's track is the first panel's.
  expect(textOf(inline({ panels: 'sessions,plan' })[1]!)).toContain(labelOf('sessions'))
})

test('Panels naming none the Deck knows falls back to all four, as panelsFrom does', () => {
  for (const panels of ['', 'nope', undefined, 3]) expect(inOrder(tracks(bigger({ panels })), [...PANELS])).toBe(true)
})

test('Motion off: still rules, the same frame at any time; on, the train runs', () => {
  const still = bigger({ motion: false })
  for (const ms of [STEP_MS * 3, 1234, 99_999]) expect(same(bigger({ motion: false }, ms), still)).toBe(true)
  expect(deckPreview.frameMs({ motion: false })).toBeNull()
  expect(deckPreview.frameMs({})).toBe(STEP_MS)
  const frames = [0, 5, 20, 40, 60, 90].map(step => bigger({ motion: true }, step * STEP_MS))
  expect(new Set(frames.map(frame => JSON.stringify(frame))).size).toBeGreaterThan(1)
  expect(frames.some(hasTrain)).toBe(true)
  expect(hasTrain(still)).toBe(false)
})

test('Open at start is said in words', () => {
  expect(deckPreview.note({ openOnStart: true }, NOW)).toContain('start')
  expect(deckPreview.note({ openOnStart: false }, NOW)).toContain('/deck')
})

test('every theme key the panels use has a color, and every cell is a CSS color', () => {
  const keys = new Set(
    samplePanels(NOW, 0)
      .flatMap(panel => [...panel.rows.flat(), ...panel.label, ...(panel.summary ?? [])])
      .flatMap(run => [run.color, run.backgroundColor])
      .filter((key): key is string => key !== undefined && !key.startsWith('rgb(')),
  )
  for (const key of keys) expect(Object.hasOwn(THEME, key)).toBe(true)
  for (const values of [{}, { motion: false }, { panels: 'sessions' }]) {
    for (const ms of [0, 700, 5000]) {
      for (const [char, color, look] of [...bigger(values, ms), ...inline(values, ms)].flat()) {
        expect(char.length).toBeGreaterThan(0)
        expect(isCssColor(color)).toBe(true)
        if (look?.background !== undefined) expect(isCssColor(look.background)).toBe(true)
      }
    }
  }
})

test('keyed by mod name, reading its three options', () => {
  expect(PREVIEWS.get('deck')).toBe(deckPreview)
  expect([...deckPreview.options].sort()).toEqual(['motion', 'openOnStart', 'panels'])
  expect([...PREVIEWS.keys()].sort()).toEqual(['clawd-mods', 'deck', 'rainbow-prompt', 'spinner', 'status-band'])
})

test('the train runs only when a configured panel moves, as the terminal decides it', () => {
  // limits and sessions never move on their own: with Motion on the terminal
  // draws its track module standing still (deck/hooks/register.tsx, track.tsx).
  const values = { panels: 'limits,sessions', motion: true }
  expect(deckPreview.frameMs(values)).toBeNull()
  const still = bigger(values)
  for (const step of [0, 5, 20, 40, 60, 90]) {
    const frame = bigger(values, step * STEP_MS)
    expect(hasTrain(frame)).toBe(false)
    expect(same(frame, still)).toBe(true)
  }
  // Its tracks are the track module's cells, idle: the label and its gaps in the label's ink, bold.
  const limits = samplePanels(NOW, 0).find(panel => panel.id === 'limits')!
  const want = trackCells(trackLabel(limits), limits.right, 36, 36)
  const row = still.find(r => textOf(r).includes(trackLabel(limits)))!.slice(2)
  expect(textOf(row)).toBe(want.map(cell => cell.ch).join(''))
  const inks = { line: THEME[INK.route], label: THEME[INK.here], right: THEME[INK.ahead] }
  expect(row.map(([, color]) => color)).toEqual(want.map(cell => inks[cell.part]))
  expect(row.map(([, , look]) => look?.bold === true)).toEqual(want.map(cell => cell.part === 'label'))
  // A moving panel among them starts the train again.
  expect(deckPreview.frameMs({ panels: 'limits,timeline', motion: true })).toBe(STEP_MS)
})
