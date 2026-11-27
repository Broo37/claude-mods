import { DARK, decorationsOf, wordsIn } from '../../../../rainbow-prompt/hooks/paint'
import type { Cell, Look, Rows, RowsPreview, Values } from './cells'
import { cellsOf, PROMPT, TEXT } from './cells'

// rainbow-prompt's preview: a sample prompt painted by the mod's own
// decorationsOf with the Rainbow words option, in its dark-theme paints. A word
// of the option the sample lacks is added at its end, so a newly typed word
// shows painted at once.

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })

/** The sample prompt: a rainbow word, a ticket id, a path and a link. */
export const SAMPLE = 'ultrathink about the ticket ABC-123 in src/app.ts, see https://example.com'

// A word stands in the text by itself, in any case: the mod's own rule (paint.ts patternOf).
const standsIn = (text: string, word: string) =>
  new RegExp(`(?<!\\w)${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'i').test(text)

/** The sample with every word of the option it lacks added. */
export const sampleFor = (words: readonly string[]) =>
  words.reduce((text, word) => (standsIn(text, word) ? text : `${text} ${word}`), SAMPLE)

function line(values: Values): Rows {
  const words = wordsIn(values.words)
  const text = sampleFor(words)
  // Laid on in order, as the prompt box lays them: a later paint wins where two
  // meet. The mod counts in UTF-16 code units, so the looks are kept a code unit each.
  const looks = Array.from({ length: text.length }, (): { color: string } & Look => ({ color: TEXT }))
  for (const d of decorationsOf(text, words, DARK)) {
    for (let i = Math.max(0, d.start); i < Math.min(d.end, text.length); i++) {
      const at = looks[i]!
      if (d.color !== undefined) at.color = d.color
      if (d.backgroundColor !== undefined) at.background = d.backgroundColor
      if (d.bold === true) at.bold = true
      if (d.underline === true) at.underline = true
    }
  }
  // A cell a grapheme (an emoji, a letter and its accent), drawn as its first code unit is painted.
  const cells = [...graphemes.segment(text)].map(({ segment, index }): Cell => {
    const { color, ...look } = looks[index]!
    return Object.keys(look).length > 0 ? [segment, color, look] : [segment, color]
  })
  return [[...cellsOf('> ', PROMPT), ...cells]]
}

export const rainbowPreview: RowsPreview = {
  kind: 'rows',
  mod: 'rainbow-prompt',
  options: ['words'],
  describe: 'A prompt as it colors while you type, after Apply.',
  note: () => null,
  frameMs: () => null,
  inline: line,
}
