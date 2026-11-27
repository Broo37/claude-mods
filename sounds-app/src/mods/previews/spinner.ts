import { lookOf, LOOKS } from '../../../../spinner/hooks/looks'
import { CLAUDE_ORANGE, frameNo, saidOf } from '../../../../spinner/hooks/strip'

// The spinner's preview in the Mod settings tab: the strip the spinner mod
// draws for a style that long into a turn, cell by cell, and the wording it
// puts beside it. Frames, timing, inks and the fallbacks all come from the
// mod's own modules; nothing is copied here.

/** A cell to draw: its character and its CSS color (#rrggbb). */
export type Cell = readonly [char: string, color: string]

/** The verb the preview shows in the wording's {}. */
export const VERB = 'Thinking'

// The mod's wording when the option is left empty (spinner/hooks/register.tsx).
const WORDING = '{}...'

const css = (rgb: number) => `#${(rgb & 0xffffff).toString(16).padStart(6, '0')}`

/** What the preview line shows for a style and a wording, that long into a turn. */
export function previewAt(style: unknown, format: unknown, elapsedMs: number): { cells: Cell[]; text: string } {
  const { frames, frameMs, ink } = lookOf(style)
  const frame = frameNo(frames.length, elapsedMs, frameMs)
  const strip = frames[frame] ?? ''
  const cells: Cell[] = []
  // Cell by cell as the mod's cellsOf walks a frame.
  for (let column = 0; column < strip.length; column++) {
    const codePoint = strip.codePointAt(column) ?? 0x20
    cells.push([String.fromCodePoint(codePoint), css(ink === undefined ? CLAUDE_ORANGE : ink(CLAUDE_ORANGE, codePoint, column, frame))])
  }
  const wording = typeof format === 'string' && format.trim() !== '' ? format : WORDING
  return { cells, text: saidOf(wording, { word: VERB, message: null, suffix: '' }) }
}

export const spinnerPreview = {
  kind: 'spinner' as const,
  mod: 'spinner',
  /** The mod's options the preview reads: the animation and the wording. */
  options: { style: 'style', format: 'format' },
  /** The wording's color: the mod draws it in Claude's color. */
  textColor: css(CLAUDE_ORANGE),
  /** Every style there is, in the mod's order: the gallery. */
  styles: [...LOOKS.keys()],
  /** How long a frame of the style stays. */
  frameMs: (style: unknown) => lookOf(style).frameMs,
  at: previewAt,
}
