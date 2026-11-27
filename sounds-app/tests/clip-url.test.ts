import { expect, test } from 'bun:test'
import { join } from 'node:path'

import { clipNameOf, resolveClip } from '../src/clip-url'

const FOLDER = 'D:\\Media\\Music\\notification'

test('a plain mp3 name is joined to the folder', () => {
  expect(resolveClip(FOLDER, 'a.mp3')).toBe(join(FOLDER, 'a.mp3'))
  expect(resolveClip(FOLDER, 'Hu Tao - yahoo!.MP3')).toBe(join(FOLDER, 'Hu Tao - yahoo!.MP3'))
  expect(resolveClip(FOLDER, 'café.mp3')).toBe(join(FOLDER, 'café.mp3'))
})

for (const name of ['..\\x.mp3', '../x.mp3', 'C:\\x.mp3', 'C:x.mp3', '\\\\server\\share\\x.mp3', 'a.wav', 'sub\\a.mp3', 'sub/a.mp3', '', '.mp3', '..', 'a.mp3\0.txt', ' a.mp3']) {
  test(`refuses ${JSON.stringify(name)}`, () => {
    expect(resolveClip(FOLDER, name)).toBe(null)
  })
}

test('no folder, no clip', () => {
  expect(resolveClip('', 'a.mp3')).toBe(null)
})

test('the clip name comes back out of a clip:// url, decoded', () => {
  expect(clipNameOf('clip://x/caf%C3%A9%20one.mp3')).toBe('café one.mp3')
  expect(clipNameOf('clip://x/a%2F..%2Fb.mp3')).toBe('a/../b.mp3')
  expect(clipNameOf('clip://x/%E0%A4%A')).toBe(null)
  expect(clipNameOf('not a url')).toBe(null)
})
