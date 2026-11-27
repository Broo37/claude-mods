import { type ClawdProps, create, FRAME_MS, type Mz, step } from '../../../../clawd-mods/hooks/clawd-cells'
import type { SkyProps } from '../../../../clawd-mods/hooks/sky'
import type { Cell, Rows, RowsPreview, Values } from './cells'
import { cellsOf, promptRow, TEXT } from './cells'

// clawd-mods' preview: Clawd as the mod's own create/step draw him, under his
// sky row (skyRows, by way of step) for the local clock, above a fake prompt.
// The weather is a sample (a clear sky, the sun up 06:00 to 18:00): the
// preview makes no network call, and City only names the place in the note.

/** Clawd's body color (clawd-cells.ts), by which a test knows he is drawn. */
export const BODY = '#D77757'

// How wide the yard is, in the strip and in the pop-up alike: one Clawd for both.
const COLS = 48

// He is replayed from a fixed start each lap, so a moment always draws the same.
const LAP_TICKS = 1000

const showsBand = (values: Values) => values.band !== false
const showsSky = (values: Values) => values.sky !== false
const cityOf = (values: Values) => (typeof values.city === 'string' ? values.city.trim() : '')

/** The sample sky for that moment: clear, the sun up from 06:00 to 18:00 local time. */
function skyAt(now: number): SkyProps {
  const day = new Date(now)
  const sunrise = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 6).getTime()
  const sunset = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 18).getTime()
  return { kind: 'clear', sunrise, sunset, now }
}

const propsFor = (sky: SkyProps | null): ClawdProps => ({
  mood: 'idle',
  halves: 5,
  isCrit: false,
  worried: false,
  event: null,
  sky,
  control: { kind: 'auto' },
  overhead: null,
  width: COLS,
})

// A small seeded generator: his walks and acts are chosen by Math.random, and
// a preview must draw the same for the same moment.
function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

type Run = { m: Mz; tick: number; random: () => number }

// One replay a sky setting and minute of the clock (the sky is drawn for that
// minute), kept so the next frame is one step on, not a replay.
const runs = new Map<string, Run>()

/** Runs `work` with Math.random drawn from `random`. */
function withRandom<T>(random: () => number, work: () => T): T {
  const own = Math.random
  Math.random = random
  try {
    return work()
  } finally {
    Math.random = own
  }
}

/** His four rows (the sky row, then his three) that long in. */
function clawdRows(isSky: boolean, elapsedMs: number, now: number): Cell[][] {
  const tick = Math.floor(Math.max(0, elapsedMs) / FRAME_MS) % LAP_TICKS
  const minute = Math.floor(now / 60_000)
  const sky = isSky ? skyAt(minute * 60_000) : null
  const key = `${isSky}:${minute}`
  let run = runs.get(key)
  if (run === undefined || run.tick > tick) {
    runs.clear()
    const random = seeded(0xc1a3d)
    run = { m: withRandom(random, () => create(propsFor(sky))), tick: 0, random }
    runs.set(key, run)
  }
  const { m, random } = run
  withRandom(random, () => {
    for (; run.tick < tick; run.tick++) step(m, COLS)
  })
  return m.rows.map(row => row.flatMap(r => cellsOf(r.text, r.fg ?? TEXT, r.bg !== undefined || r.dim === true ? { ...(r.bg !== undefined && { background: r.bg }), ...(r.dim === true && { dim: true }) } : undefined)))
}

function full(values: Values, elapsedMs: number, now: number): Rows {
  if (!showsBand(values)) return [promptRow()]
  const [skyRow = [], ...clawd] = clawdRows(showsSky(values), elapsedMs, now)
  return [...(showsSky(values) ? [skyRow] : []), ...clawd, promptRow()]
}

function strip(values: Values, elapsedMs: number, now: number): Rows {
  // Two rows: the sky and his eyes, or with the sky off his top two rows.
  return showsBand(values) ? full(values, elapsedMs, now).slice(0, 2) : [promptRow()]
}

export const clawdPreview: RowsPreview = {
  kind: 'rows',
  mod: 'clawd-mods',
  options: ['band', 'sky', 'city'],
  describe: 'Clawd above the prompt under his sky, after Apply.',
  note(values, now) {
    if (!showsBand(values)) return 'Band off: nothing above the prompt; /clawd still opens his pane.'
    const city = cityOf(values)
    const place = city === '' ? 'the place found from your internet address' : city
    const hour = new Date(now).getHours()
    if (!showsSky(values)) return `Sky off: the row above Clawd stays empty (left out here). Weather and sun would be for ${place}.`
    return `Sky for ${place}: sample weather (clear), ${hour >= 6 && hour < 18 ? 'day' : 'night'} by your clock.`
  },
  frameMs: values => (showsBand(values) ? FRAME_MS : null),
  inline: strip,
  bigger: { title: 'clawd-mods', at: full },
}
