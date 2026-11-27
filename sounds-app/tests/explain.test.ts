import { expect, test } from 'bun:test'

import { EVENTS } from '../../sounds/hooks/events'
import { EXPLAIN } from '../src/explain'

const MARK = '◄ plays here'

test('every moment has an explanation, and nothing else does', () => {
  expect(Object.keys(EXPLAIN).sort()).toEqual(EVENTS.map(e => e.key).sort())
})

for (const e of EVENTS) {
  test(`${e.key}: a short sentence and a 3-6 line picture with one marker`, () => {
    const one = EXPLAIN[e.key]
    expect(one).toBeDefined()
    expect(one!.when.trim().length).toBeGreaterThan(0)
    expect(one!.when.length).toBeLessThan(220)
    expect(one!.picture.length).toBeGreaterThanOrEqual(3)
    expect(one!.picture.length).toBeLessThanOrEqual(6)
    expect(one!.picture.filter(line => line.includes(MARK)).length).toBe(1)
  })
}
