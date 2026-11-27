import { DARK, decorationsOf, wordsIn } from '../../../../rainbow-prompt/hooks/paint'
import type { Look, Rows, RowsPreview, Values } from './cells'
import { cellsOf, PROMPT, TEXT } from './cells'

// rainbow-prompt's preview: a sample prompt painted by the mod's own
// decorationsOf with the Rainbow words option, in its dark-theme paints. A word
// of the option the sample lacks is added at its end, so a newly typed word
// shows painted at once.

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
  // Laid on in order, as the prompt box lays them: a later paint wins where two meet.
  const looks = Array.from(text, (): { color: string } & Look => ({ color: TEXT }))
  for (const d of decorationsOf(text, words, DARK)) {
    for (let i = d.start; i < d.end; i++) {
      const at = looks[i]!
      if (d.color !== undefined) at.color = d.color
      if (d.backgroundColor !== undefined) at.background = d.backgroundColor
      if (d.bold === true) at.bold = true
      if (d.underline === true) at.underline = true
    }
  }
  // The sample is all one code unit a character, so index i is cell i.
  const cells = [...text].map((char, i) => {
    const { color, ...look } = looks[i]!
    return cellsOf(char, color, Object.keys(look).length > 0 ? look : undefined)[0]!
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
