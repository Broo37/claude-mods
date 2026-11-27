// What a mod's preview draws in the Mod settings tab: rows of cells, each a
// character in a CSS color and, where the mod draws one, a ground, bold, dim or
// underline. Shared by every preview but spinner's (which has its own line).

/** How a cell is drawn beyond its color. */
export type Look = { background?: string; bold?: boolean; dim?: boolean; underline?: boolean }

/** A cell: one character (a grapheme: an emoji with its selector stays whole) and its CSS color. */
export type Cell = readonly [char: string, color: string, look?: Look]

export type Rows = Cell[][]

/** The option values a preview reads, by option name, as the tab's controls show them. */
export type Values = Readonly<Record<string, unknown>>

/** A preview drawn as rows of cells: a strip under the options and, for most, a bigger picture. */
export type RowsPreview = {
  kind: 'rows'
  mod: string
  /** The mod's options the preview reads. */
  options: readonly string[]
  /** What the strip shows, said under "Preview". */
  describe: string
  /** Options that change no picture, said in words (null: none to say). */
  note(values: Values, now: number): string | null
  /** How often the picture moves, or null when it holds still for these values. */
  frameMs(values: Values): number | null
  /** The strip: at most two rows. */
  inline(values: Values, elapsedMs: number, now: number): Rows
  /** The full picture, in the "See it bigger…" pop-up; none for a mod whose strip is all of it. */
  bigger?: { title: string; at(values: Values, elapsedMs: number, now: number): Rows }
}

/** The terminal's own text color in the preview (a dark terminal), for text a mod leaves uncolored. */
export const TEXT = '#d4d4d4'

/** The prompt's "> ", and the hint a prompt shows while it is empty. */
export const PROMPT = '#8a8a8a'

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })

/** A text as cells, a grapheme each, all in one color and look. */
export function cellsOf(text: string, color: string = TEXT, look?: Look): Cell[] {
  return [...graphemes.segment(text)].map(({ segment }) => (look === undefined ? [segment, color] : [segment, color, look]))
}

/** The text a row of cells reads. */
export const textOf = (cells: readonly Cell[]) => cells.map(([char]) => char).join('')

/** An empty prompt line, as Claude Code shows it while nothing is typed. */
export const promptRow = (hint = 'Try "fix the flaky test"'): Cell[] => [...cellsOf('> ', PROMPT), ...cellsOf(hint, PROMPT, { dim: true })]

/** A color a page can set: #rgb/#rrggbb or rgb(r,g,b). */
export const isCssColor = (color: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) || /^rgb\(\d{1,3},\s*\d{1,3},\s*\d{1,3}\)$/.test(color)
