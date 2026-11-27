import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { checkedClip, clipNameOf, resolveClip } from '../src/clip-url'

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

let root = ''
let clips = ''

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'sounds-clip-'))
  clips = join(root, 'clips')
  await mkdir(clips)
  await writeFile(join(clips, 'a.mp3'), 'x')
  await writeFile(join(root, 'secret.mp3'), 'outside')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

test('a real mp3 in the folder is served, at its checked path', async () => {
  expect(await checkedClip(clips, 'a.mp3')).toBe(await realpath(join(clips, 'a.mp3')))
})

test('a missing clip, a bad name or a folder named .mp3 is refused', async () => {
  await mkdir(join(clips, 'dir.mp3'))
  expect(await checkedClip(clips, 'gone.mp3')).toBe(null)
  expect(await checkedClip(clips, '..\secret.mp3')).toBe(null)
  expect(await checkedClip(clips, 'dir.mp3')).toBe(null)
})

test('an mp3 that is a symlink to a file outside the folder is refused', async () => {
  await symlink(join(root, 'secret.mp3'), join(clips, 'link.mp3'), 'file')
  expect(await checkedClip(clips, 'link.mp3')).toBe(null)
})

test('an mp3 that is a symlink to a file inside the folder is refused too', async () => {
  await symlink(join(clips, 'a.mp3'), join(clips, 'alias.mp3'), 'file')
  expect(await checkedClip(clips, 'alias.mp3')).toBe(null)
})

test('an mp3 that is a junction is refused', async () => {
  await mkdir(join(root, 'elsewhere'))
  await symlink(join(root, 'elsewhere'), join(clips, 'j.mp3'), 'junction')
  expect(await checkedClip(clips, 'j.mp3')).toBe(null)
})

test('a clips folder reached through a junction still serves its own files', async () => {
  await symlink(clips, join(root, 'via'), 'junction')
  expect(await checkedClip(join(root, 'via'), 'a.mp3')).toBe(await realpath(join(clips, 'a.mp3')))
})
