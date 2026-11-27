import { barCells, barSpans, glintCells, rgb } from '../../../../status-band/hooks/format'
import { FRAME_MS, GLINT_REACH, GLINT_STEP, WORK_GAP_MS } from '../../../../status-band/hooks/glint'
import { linesOf, positionOf, sizeOf } from '../../../../status-band/hooks/layout'
import type { Segment } from '../../../../status-band/hooks/layout'
import type { Cell, Rows, RowsPreview, Values } from './cells'
import { cellsOf, PROMPT, promptRow, TEXT } from './cells'
import { sampleView } from './sample'

// status-band's preview: the band its own linesOf draws for the Size, from a
// sample View, by a fake prompt row: above it, or below it after Claude Code's
// mode pill, as Position says. With Animate on a glint sweeps the bars as it
// does while Claude works (one sweep every WORK_GAP_MS), at the mod's pace.

// The pill Claude Code draws before a band below the prompt in the default
// mode, and the " · " after it (status-band/hooks/layout.ts hintShift).
const PILL = '⏸ manual mode on'

const isAnimated = (values: Values) => values.animate !== false

/** Where the glint's head stands that long in, or null between sweeps (or with Animate off). */
function glintAt(elapsedMs: number, reach: number, animated: boolean): number | null {
  if (!animated || reach === 0) return null
  // Each frame of a sweep moves the head on; past the longest box the sweep ends.
  const frame = Math.floor((elapsedMs % WORK_GAP_MS) / FRAME_MS)
  const head = -GLINT_REACH + GLINT_STEP * frame
  return frame === 0 || head > reach + GLINT_REACH ? null : head
}

const isBar = (segment: Segment): segment is Extract<Segment, { bar: unknown }> => 'bar' in segment

/** A row of the band as cells, a glint over its bars where one stands. */
function rowCells(line: readonly Segment[], glint: number | null): Cell[] {
  return line.flatMap(segment => {
    if ('text' in segment) {
      return cellsOf(segment.text, segment.color === undefined ? TEXT : rgb(segment.color), segment.isBold === true ? { bold: true } : undefined)
    }
    if (!isBar(segment)) return []
    const cells = barCells(segment.percent, segment.width, segment.bar, segment.pace)
    return barSpans(glint === null ? cells : glintCells(cells, glint)).flatMap(span =>
      cellsOf(span.text, rgb(span.color), span.backgroundColor === undefined ? undefined : { background: rgb(span.backgroundColor) }),
    )
  })
}

/** The band's rows for these values, that long in. */
function band(values: Values, elapsedMs: number, now: number) {
  const lines = linesOf(sampleView(now), sizeOf(values.size))
  // How far a glint travels: the longest box the band draws, as the mod counts it.
  const reach = Math.max(0, ...lines.flat().filter(isBar).map(s => barCells(s.percent, s.width, s.bar, s.pace).filter(c => c.isFilled).length))
  const glint = glintAt(elapsedMs, reach, isAnimated(values))
  return { lines, rows: lines.map(line => rowCells(line, glint)) }
}

function full(values: Values, elapsedMs: number, now: number): Rows {
  const { rows } = band(values, elapsedMs, now)
  if (positionOf(values.position) === 'above') return [...rows, promptRow()]
  // Below: the first row follows the pill on its line, the others stand under it.
  const [first = [], ...others] = rows
  return [promptRow(), [...cellsOf(`${PILL} · `, PROMPT), ...first], ...others]
}

function strip(values: Values, elapsedMs: number, now: number): Rows {
  const { lines, rows } = band(values, elapsedMs, now)
  // A two-row cut: the band's first row with a bar, and the prompt on its side.
  const at = Math.max(0, lines.findIndex(line => line.some(isBar)))
  const row = rows[at] ?? []
  return positionOf(values.position) === 'above' ? [row, promptRow()] : [promptRow(), row]
}

export const statusBandPreview: RowsPreview = {
  kind: 'rows',
  mod: 'status-band',
  options: ['tab', 'size', 'animate', 'position'],
  describe: 'A row of the band by the prompt, with sample readings, after Apply.',
  note: values =>
    values.tab === false
      ? 'Status tab off: the band always shows by the prompt.'
      : 'Status tab on: the status shows in a tab of the side pane, and this band only where that tab can’t show.',
  frameMs: values => (isAnimated(values) ? FRAME_MS : null),
  inline: strip,
  bigger: { title: 'status-band', at: full },
}
