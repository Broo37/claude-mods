import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { defaults, parseSounds, showSounds, withEvent } from '../../sounds/hooks/settings-file'
import { applyChange, pathsFor, readView, removeMuteFile, resetBad, writeWhole } from '../src/store'
import type { HooksPaths } from '../src/store'

const NOW = new Date(2026, 10, 27, 14, 0).getTime()

let home = ''
let p: HooksPaths
let clips = ''

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'sounds-app-'))
  p = pathsFor(home)
  clips = join(home, 'clips')
  await mkdir(join(home, '.claude', 'hooks'), { recursive: true })
  await mkdir(clips)
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

const textOf = (path: string) => readFile(path, 'utf8')
const exists = (path: string) => Bun.file(path).exists()
const withFolder = (folder = clips) => ({ ...defaults(), folder })

test('paths sit in .claude/hooks under the home folder', () => {
  expect(p.sounds).toBe(join(home, '.claude', 'hooks', 'sounds.json'))
  expect(p.muted).toBe(join(home, '.claude', 'hooks', 'sounds.muted'))
})

test('a missing file reads as the defaults and is not written', async () => {
  const v = await readView(p)
  expect(v.sounds).toEqual(defaults())
  expect(v.isBad).toBe(false)
  expect(await exists(p.sounds)).toBe(false)
})

test('a change keeps an edit made outside between two reads', async () => {
  await writeFile(p.sounds, showSounds(withFolder()))
  await readView(p)
  // /sound turns "finished" on while the window is open
  await writeFile(p.sounds, showSounds(withEvent(withFolder(), 'finished', { on: true, clip: 'a.mp3' })))
  const v = await applyChange(p, { kind: 'event', key: 'question', on: true, clip: 'b.mp3' }, NOW)
  const s = parseSounds(await textOf(p.sounds)).sounds
  expect(s.events.finished).toEqual({ on: true, clip: 'a.mp3' })
  expect(s.events.question).toEqual({ on: true, clip: 'b.mp3' })
  expect(v.sounds).toEqual(s)
})

test('the written text is exactly showSounds', async () => {
  await writeFile(p.sounds, JSON.stringify(withFolder()))
  await applyChange(p, { kind: 'enabled', value: false }, NOW)
  expect(await textOf(p.sounds)).toBe(showSounds({ ...withFolder(), enabled: false }))
})

test('a change to only the switch keeps the clip, and to only the clip keeps the switch', async () => {
  await writeFile(p.sounds, showSounds(withEvent(withFolder(), 'finished', { on: true, clip: 'a.mp3' })))
  await applyChange(p, { kind: 'event', key: 'finished', on: false }, NOW)
  expect(parseSounds(await textOf(p.sounds)).sounds.events.finished).toEqual({ on: false, clip: 'a.mp3' })
  await applyChange(p, { kind: 'event', key: 'finished', clip: 'b.mp3' }, NOW)
  expect(parseSounds(await textOf(p.sounds)).sounds.events.finished).toEqual({ on: false, clip: 'b.mp3' })
})

test('an unknown moment changes nothing', async () => {
  const before = showSounds(withFolder())
  await writeFile(p.sounds, before)
  await applyChange(p, { kind: 'event', key: 'nope', on: true }, NOW)
  expect(await textOf(p.sounds)).toBe(before)
})

test('a bad file is never overwritten by a change', async () => {
  await writeFile(p.sounds, '{ not json')
  const v = await applyChange(p, { kind: 'enabled', value: false }, NOW)
  expect(v.isBad).toBe(true)
  expect(await textOf(p.sounds)).toBe('{ not json')
})

test('reset keeps the bad text as sounds.json.bad and writes the defaults', async () => {
  await writeFile(p.sounds, '{ not json')
  const v = await resetBad(p)
  expect(await textOf(`${p.sounds}.bad`)).toBe('{ not json')
  expect(await textOf(p.sounds)).toBe(showSounds(defaults()))
  expect(v.isBad).toBe(false)
})

test('reset leaves a good file alone', async () => {
  const before = showSounds(withFolder())
  await writeFile(p.sounds, before)
  await resetBad(p)
  expect(await textOf(p.sounds)).toBe(before)
  expect(await exists(`${p.sounds}.bad`)).toBe(false)
})

test('clips: .mp3 only, any case, sorted, folders left out', async () => {
  for (const name of ['b.mp3', 'A.MP3', 'c.wav', 'notes.txt', 'Z.Mp3']) await writeFile(join(clips, name), 'x')
  await mkdir(join(clips, 'sub.mp3'))
  await writeFile(p.sounds, showSounds(withFolder()))
  const v = await readView(p)
  expect(v.clips).toEqual(['A.MP3', 'b.mp3', 'Z.Mp3'])
  expect(v.isFolderMissing).toBe(false)
})

test('a missing clips folder is said, with no clips', async () => {
  await writeFile(p.sounds, showSounds(withFolder(join(home, 'nowhere'))))
  const v = await readView(p)
  expect(v.isFolderMissing).toBe(true)
  expect(v.clips).toEqual([])
})

test('mute 30m sets mutedUntil 30 minutes on and keeps the master switch', async () => {
  await writeFile(p.sounds, showSounds(withFolder()))
  const v = await applyChange(p, { kind: 'mute', duration: '30m' }, NOW)
  expect(v.sounds.mutedUntil).toBe(NOW + 1_800_000)
  expect(v.sounds.enabled).toBe(true)
})

test('mute until unmuted turns the master switch off; unmute turns it on and clears the time', async () => {
  await writeFile(p.sounds, showSounds({ ...withFolder(), mutedUntil: NOW + 5 }))
  let v = await applyChange(p, { kind: 'mute', duration: null }, NOW)
  expect(v.sounds.enabled).toBe(false)
  v = await applyChange(p, { kind: 'unmute' }, NOW)
  expect(v.sounds.enabled).toBe(true)
  expect(v.sounds.mutedUntil).toBe(null)
})

test('a mute word that is not a duration changes nothing', async () => {
  const before = showSounds(withFolder())
  await writeFile(p.sounds, before)
  await applyChange(p, { kind: 'mute', duration: 'soon' }, NOW)
  expect(await textOf(p.sounds)).toBe(before)
})

test('the folder change is written', async () => {
  await writeFile(p.sounds, showSounds(withFolder()))
  const v = await applyChange(p, { kind: 'folder', path: join(home, 'elsewhere') }, NOW)
  expect(v.sounds.folder).toBe(join(home, 'elsewhere'))
  expect(v.isFolderMissing).toBe(true)
})

test('the mute file is seen, and removed', async () => {
  await writeFile(p.muted, '')
  expect((await readView(p)).isMuteFile).toBe(true)
  const v = await removeMuteFile(p)
  expect(v.isMuteFile).toBe(false)
  expect(await exists(p.muted)).toBe(false)
})

test('a first change on a missing file writes the defaults with that change', async () => {
  await applyChange(p, { kind: 'event', key: 'finished', on: true }, NOW)
  expect(await textOf(p.sounds)).toBe(showSounds(withEvent(defaults(), 'finished', { on: true })))
})

test('the hooks folder is made when it is not there yet', async () => {
  await rm(join(home, '.claude'), { recursive: true })
  await applyChange(p, { kind: 'enabled', value: false }, NOW)
  expect(await exists(p.sounds)).toBe(true)
})

test('no temp file is left behind', async () => {
  await writeFile(p.sounds, showSounds(withFolder()))
  await applyChange(p, { kind: 'enabled', value: false }, NOW)
  await writeFile(p.sounds, '{ bad')
  await resetBad(p)
  const names = await readdir(join(home, '.claude', 'hooks'))
  expect(names.sort()).toEqual(['sounds.json', 'sounds.json.bad'])
})

test('two saves at once each use their own temp file, and both land', async () => {
  await writeFile(p.sounds, showSounds(withFolder()))
  const results = await Promise.allSettled(
    Array.from({ length: 8 }, (_, i) => applyChange(p, { kind: 'event', key: i % 2 ? 'finished' : 'question', on: true }, NOW)),
  )
  expect(results.filter(r => r.status === 'rejected')).toEqual([])
  const s = parseSounds(await textOf(p.sounds)).sounds
  expect(s.events.finished?.on).toBe(true)
  expect(s.events.question?.on).toBe(true)
  const names = await readdir(join(home, '.claude', 'hooks'))
  expect(names).toEqual(['sounds.json'])
})

test('a rename that fails removes its temp file', async () => {
  // sounds.json is a folder with a file in it: the rename over it fails.
  await mkdir(p.sounds)
  await writeFile(join(p.sounds, 'keep'), 'x')
  await expect(writeWhole(p.sounds, 'text')).rejects.toThrow()
  const names = await readdir(join(home, '.claude', 'hooks'))
  expect(names).toEqual(['sounds.json'])
})

test('writes from outside the queue at once each land, with no temp left', async () => {
  const texts = Array.from({ length: 12 }, (_, i) => `text ${i}`)
  await Promise.all(texts.map(t => writeWhole(p.sounds, t)))
  expect(texts).toContain(await textOf(p.sounds))
  expect(await readdir(join(home, '.claude', 'hooks'))).toEqual(['sounds.json'])
})

// A read that fails the way Windows does while another process holds the file.
const failing = (code: string) => async (path: string) => {
  if (path === p.sounds) throw Object.assign(new Error(`${code}: resource busy or locked, open '${path}'`), { code })
  return readFile(path, 'utf8')
}

test('a read error other than a missing file is flagged unreadable, not missing', async () => {
  const before = showSounds(withEvent(withFolder(), 'finished', { on: true, clip: 'a.mp3' }))
  await writeFile(p.sounds, before)
  const v = await readView(p, failing('EBUSY'))
  expect(v.isUnreadable).toBe(true)
  expect(v.isBad).toBe(false)
  expect((await readView(p)).isUnreadable).toBe(false)
})

test('a missing file is not unreadable', async () => {
  expect((await readView(p)).isUnreadable).toBe(false)
  expect((await readView(p, failing('ENOENT'))).isUnreadable).toBe(false)
})

test('a change while the file is unreadable is refused and writes nothing', async () => {
  const before = showSounds(withEvent(withFolder(), 'finished', { on: true, clip: 'a.mp3' }))
  await writeFile(p.sounds, before)
  for (const code of ['EBUSY', 'EPERM', 'EACCES']) {
    const v = await applyChange(p, { kind: 'event', key: 'question', on: true }, NOW, failing(code))
    expect(v.isUnreadable).toBe(true)
    expect(await textOf(p.sounds)).toBe(before)
  }
  expect(await readdir(join(home, '.claude', 'hooks'))).toEqual(['sounds.json'])
})

test('reset while the file is unreadable is refused and writes nothing', async () => {
  await writeFile(p.sounds, '{ bad')
  const v = await resetBad(p, failing('EBUSY'))
  expect(v.isUnreadable).toBe(true)
  expect(await textOf(p.sounds)).toBe('{ bad')
  expect(await exists(`${p.sounds}.bad`)).toBe(false)
})
