import { planPanelOf } from '../../../../clean-view/hooks/rows'
import type { CleanViewChecklist } from '../../../../clean-view/types'
import { headerOf, INK, panelsFrom, routeOf, trackOf, tripOf } from '../../../../deck/hooks/frame'
import type { DeckPanel, DeckRun } from '../../../../deck/hooks/frame'
import { headOf, STEP_MS, trackCells } from '../../../../deck/hooks/train'
import { limitsPanelOf, sessionsPanelOf } from '../../../../status-band/hooks/deck'
import type { Turn } from '../../../../tool-waterfall/hooks/chart'
import { timelinePanelOf } from '../../../../tool-waterfall/hooks/panel'
import type { Cell, Look, Rows, RowsPreview, Values } from './cells'
import { cellsOf, TEXT } from './cells'
import { sampleView } from './sample'

// deck's preview: the Deck's side pane laid out as deck/hooks/register.tsx
// lays it (header, then each panel of the Panels option, in its order, under
// its track), each panel lent by its own mod's builder from sample data: the
// plan by clean-view, the limits and the sessions by status-band, the timeline
// by tool-waterfall. With Motion on the tracks are the track module's cells
// (train.ts), and while a configured panel moves on its own the train runs its
// trip down them and the spur at the Deck's pace; off, the tracks are still rules.

/**
 * Claude Code's dark theme, for the theme keys the Deck and its panels draw in
 * (the window is dark; a light theme's inks differ).
 */
export const THEME: Readonly<Record<string, string>> = {
  text: 'rgb(255,255,255)',
  inactive: 'rgb(153,153,153)',
  subtle: 'rgb(80,80,80)',
  suggestion: 'rgb(177,185,249)',
  permission: 'rgb(177,185,249)',
  warning: 'rgb(255,193,7)',
  error: 'rgb(255,107,128)',
  success: 'rgb(78,186,101)',
  claude: 'rgb(215,119,87)',
  planMode: 'rgb(72,150,140)',
  bashBorder: 'rgb(253,93,177)',
}

const inkOf = (key: string | undefined) => (key === undefined ? TEXT : key.startsWith('rgb(') || key.startsWith('#') ? key : (THEME[key] ?? TEXT))

// The Deck's measures (deck/hooks/register.tsx): the pane's gutter, the rows
// the timeline and the sessions may take, and the spur's rows.
const GUTTER = 2
const TIMELINE_ROWS = 10
const SESSIONS_ROWS = 8
const SPUR_ROWS = 2

// The pane's body: a side pane 40 columns wide, less its gutters.
const WIDTH = 36

const MINUTE = 60_000

const checklistAt = (now: number): CleanViewChecklist => ({
  title: 'Fix the cart total',
  phase: 'working',
  tasks: [
    { id: '1', name: 'Read the cart code', status: 'done', percent: 100, hasReported: true },
    { id: '2', name: 'Write a failing test', status: 'done', percent: 100, hasReported: true },
    { id: '3', name: 'Fix the rounding', status: 'active', percent: 60, hasReported: true },
    { id: '4', name: 'Run the suite', status: 'upcoming', percent: 0, hasReported: false },
  ],
  needsYouReason: null,
  stuckReason: null,
  startedAt: now - 8 * MINUTE,
  finishedAt: null,
})

// A turn still running, nine seconds in: four calls, the last one at work.
const TURN: Turn = {
  calls: [
    { id: 'a', tool: 'Read', label: 'src/cart.ts', start: 0, end: 1200, isError: false },
    { id: 'b', tool: 'Grep', label: 'total', start: 1300, end: 2100, isError: false },
    { id: 'c', tool: 'Edit', label: 'src/cart.ts', start: 2400, end: 5200, isError: false },
    { id: 'd', tool: 'Bash', label: 'bun test', start: 5600, end: null, isError: false },
  ],
  lasted: null,
}
const TURN_AT = 9000

/** The four panels as their mods lend them, from sample data, in the Deck's own order. */
export function samplePanels(now: number, tick: number): DeckPanel[] {
  const view = sampleView(now)
  return [
    planPanelOf(checklistAt(now), now, WIDTH, tick) as DeckPanel,
    limitsPanelOf(view, WIDTH) as DeckPanel,
    timelinePanelOf(TURN, TURN_AT, WIDTH, TIMELINE_ROWS) as DeckPanel,
    sessionsPanelOf(view, WIDTH, SESSIONS_ROWS) as DeckPanel,
  ]
}

const isRoute = (panel: DeckPanel) => (panel.stops?.length ?? 0) > 0

/** The label a panel's track shows: a route's job name, else the panel's title. */
export const trackLabel = (panel: DeckPanel) => (isRoute(panel) ? (panel.name ?? panel.title) : panel.title)

const lookOf = (run: DeckRun): Look | undefined => {
  const look: Look = {
    ...(run.backgroundColor !== undefined && { background: inkOf(run.backgroundColor) }),
    ...(run.isBold === true && { bold: true }),
    ...(run.isDim === true && { dim: true }),
  }
  return Object.keys(look).length > 0 ? look : undefined
}

const runCells = (runs: readonly DeckRun[]): Cell[] =>
  runs.flatMap(run =>
    run.isInverse === true
      ? cellsOf(run.text, inkOf(run.backgroundColor ?? 'text') === TEXT ? '#000000' : inkOf(run.backgroundColor), { background: inkOf(run.color ?? 'text') })
      : cellsOf(run.text, inkOf(run.color), lookOf(run)),
  )

const showsMotion = (values: Values) => values.motion !== false

/** The panels the Panels option asks for, in its order, as the Deck is lent them. */
const lentFor = (values: Values, now: number) => {
  const lent = samplePanels(now, 0)
  return panelsFrom(values.panels).flatMap(id => lent.filter(panel => panel.id === id))
}

// The trains run while a panel the Deck was lent moves on its own (the sample's
// job and turn run), as register.tsx decides it: only the panels configured.
const isMovingFor = (values: Values, now: number) => showsMotion(values) && lentFor(values, now).some(panel => panel.isLive === true)

/**
 * The pane for these values: its panels in order; whether its tracks are the
 * track module (Motion on) or still rules; and the train's step on its trip,
 * null while it stands.
 */
type Pane = { panels: DeckPanel[]; isMotion: boolean; phase: number | null; starts: Record<string, number>; cycle: number }

/** What the pane shows for these values, that long in: its panels in order, and the train's trip. */
function paneOf(values: Values, elapsedMs: number, now: number): Pane {
  const lent = lentFor(values, now)
  const shown = lent.filter(panel => panel.rows.length > 0 || isRoute(panel))
  const isMoving = isMovingFor(values, now)
  const trip = tripOf(
    shown.flatMap(panel => [
      { key: `track-${panel.id}`, lap: WIDTH + 2 },
      ...(routeOf(panel.stops ?? [], panel.phase ?? 'working', WIDTH).some(row => row.kind === 'spur') ? [{ key: 'spur', lap: SPUR_ROWS + 2 }] : []),
    ]),
  )
  return { panels: shown, isMotion: showsMotion(values), phase: isMoving ? Math.floor(Math.max(0, elapsedMs) / STEP_MS) : null, starts: trip.starts, cycle: trip.cycle }
}

/**
 * A panel's track: a still rule with Motion off; with it on, the track
 * module's cells, standing still or with the train on its leg.
 */
function trackRow(panel: DeckPanel, pane: Pane): Cell[] {
  const label = trackLabel(panel)
  const right = isRoute(panel) ? '' : panel.right
  const ink = isRoute(panel) ? INK.route : INK.here
  if (!pane.isMotion) return runCells(trackOf(label, right, WIDTH, { color: ink, isBold: true }))
  const head = pane.phase === null ? -1 : headOf(pane.phase, pane.starts[`track-${panel.id}`] ?? 0, pane.cycle)
  const lap = WIDTH + 2
  return trackCells(label, right, WIDTH, WIDTH).map((cell, at): Cell => {
    const train = cell.part === 'line' && head >= 0 && head < lap ? (at === head ? '●' : at === head - 1 ? '•' : undefined) : undefined
    if (train !== undefined) return [train, inkOf(INK.train), { bold: true }]
    if (cell.part === 'label') return [cell.ch, inkOf(ink), { bold: true }]
    return [cell.ch, inkOf(cell.part === 'right' ? INK.ahead : INK.route)]
  })
}

/** The spur's rows: the line and, with Motion on (the spur module), beside it the train when its leg comes. */
function spurRows(pane: Pane): Cell[][] {
  const head = pane.phase === null ? -2 : headOf(pane.phase, pane.starts.spur ?? 0, pane.cycle)
  return Array.from({ length: SPUR_ROWS }, (_, row): Cell[] => [
    ['┃', inkOf(INK.route)],
    ...(!pane.isMotion ? [] : [row === head ? (['●', inkOf(INK.train), { bold: true }] as Cell) : row === head - 1 ? (['•', inkOf(INK.train)] as Cell) : ([' ', TEXT] as Cell)]),
  ])
}

function bodyOf(panel: DeckPanel, pane: Pane): Cell[][] {
  if (!isRoute(panel)) return panel.rows.map(runCells)
  return routeOf(panel.stops ?? [], panel.phase ?? 'working', WIDTH).flatMap(row =>
    row.kind === 'station' ? [runCells(row.runs)] : row.kind === 'link' ? [[['┃', inkOf(INK.route)] as Cell]] : spurRows(pane),
  )
}

/** The header as the pane draws it: DECK, the job's label, and the model's at the right. */
function headerRow(panels: readonly DeckPanel[]): Cell[] {
  const plan = runCells(panels.find(panel => panel.id === 'plan')?.label ?? [])
  const model = runCells(panels.find(panel => panel.id === 'limits')?.label ?? [])
  const left = [...cellsOf('DECK', TEXT, { bold: true }), ...cellsOf(' '), ...plan]
  return [...left, ...cellsOf(' '.repeat(Math.max(1, WIDTH - left.length - model.length))), ...model]
}

const gutter = (cells: Cell[]): Cell[] => [...cellsOf(' '.repeat(GUTTER)), ...cells]

function full(values: Values, elapsedMs: number, now: number): Rows {
  const pane = paneOf(values, elapsedMs, now)
  return [
    headerRow(pane.panels),
    ...pane.panels.flatMap(panel => [[], trackRow(panel, pane), ...bodyOf(panel, pane)]),
  ].map(gutter)
}

function strip(values: Values, elapsedMs: number, now: number): Rows {
  // The header as the Deck sums it up (headerOf), and the first panel's track.
  const pane = paneOf(values, elapsedMs, now)
  const first = pane.panels[0]
  return [runCells(headerOf(pane.panels, WIDTH)), first === undefined ? [] : trackRow(first, pane)]
}

export const deckPreview: RowsPreview = {
  kind: 'rows',
  mod: 'deck',
  options: ['openOnStart', 'panels', 'motion'],
  describe: 'The Deck’s header and its first track, with sample panels, after Apply.',
  note: values =>
    values.openOnStart === false
      ? 'Open at start off: the Deck waits for /deck.'
      : 'Open at start on: the Deck opens in the side pane when a session starts; /deck closes it.',
  frameMs: values => (isMovingFor(values, Date.now()) ? STEP_MS : null),
  inline: strip,
  bigger: { title: 'deck', at: full },
}
