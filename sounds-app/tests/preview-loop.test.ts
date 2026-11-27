import { afterEach, beforeEach, expect, test } from 'bun:test'

import { previewLoop } from '../src/mods-preview'

// The Mod settings tab's one animation loop, run on stand-ins for the page's
// requestAnimationFrame and document: a picture that throws must not stop it.

let frames: ((now: number) => void)[] = []
const saved = { raf: globalThis.requestAnimationFrame, document: globalThis.document, error: console.error }

beforeEach(() => {
  frames = []
  globalThis.requestAnimationFrame = ((cb: (now: number) => void) => frames.push(cb)) as typeof requestAnimationFrame
  globalThis.document = { addEventListener() {} } as unknown as Document
  console.error = () => {}
})

afterEach(() => {
  globalThis.requestAnimationFrame = saved.raf
  globalThis.document = saved.document
  console.error = saved.error
})

// Runs the frames asked for so far, as the page would on its next paint.
const step = (now: number) => {
  const due = frames
  frames = []
  for (const cb of due) cb(now)
}

const target = () => ({}) as HTMLElement

test('a picture that throws is skipped; the others draw and the loop keeps running', () => {
  const loop = previewLoop(() => true)
  const drawn: number[] = []
  let tick = 0
  loop.play(
    target(),
    () => String(tick),
    () => {
      throw new TypeError('broken preview')
    },
  )
  loop.play(
    target(),
    () => `bad-key-${tick}`,
    () => {},
  )
  loop.play(
    target(),
    () => String(tick),
    () => void drawn.push(tick),
  )
  // A key that throws is skipped as well.
  loop.play(
    target(),
    () => {
      throw new Error('broken key')
    },
    () => {},
  )
  expect(drawn).toEqual([0])
  for (tick = 1; tick <= 3; tick++) {
    expect(frames.length).toBe(1)
    step(tick * 16)
  }
  expect(drawn).toEqual([0, 1, 2, 3])
  expect(loop.isRunning()).toBe(true)
  expect(frames.length).toBe(1)
})

test('the loop stops when nothing is shown and wakes again', () => {
  let isShown = true
  const loop = previewLoop(() => isShown)
  loop.play(target(), () => '', () => {})
  isShown = false
  step(16)
  expect(loop.isRunning()).toBe(false)
  isShown = true
  loop.wake()
  expect(loop.isRunning()).toBe(true)
  expect(frames.length).toBe(1)
})
