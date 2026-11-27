import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { parseSounds, showSounds, defaults, withEvent } from '../hooks/settings-file'

const NOW = new Date(2026, 10, 26, 14, 0).getTime()
const HOME = 'C:\\Users\\admin'
const CFG = 'C:\\Users\\admin\\.claude-personal'
const SOUNDS = `${HOME}\\.claude\\hooks\\sounds.json`

// The engine beneath the mod: files in a map, one /config row for the master switch.
const world = (on: On, master = true) => {
  const files = new Map<string, string>()
  const commands: string[] = []
  const sets: unknown[] = []
  const runs: string[][] = []
  let enabled = master
  mock.clock(on, { now: NOW })
  mock.env(on, { USERPROFILE: HOME, CLAUDE_CONFIG_DIR: CFG })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', (_, e) => {
    commands.push(e.name)
    return { value: { command: e.name } }
  })
  on('fs.read', (_, e) => (files.has(e.path) ? { value: files.get(e.path)! } : { deny: `ENOENT: ${e.path}` }))
  on('fs.write', (_, e) => {
    files.set(e.path, e.text)
    return { value: undefined }
  })
  on('fs.stat', (_, e) =>
    files.has(e.path) ? { value: { kind: 'file', size: 0, mtimeMs: 0, isLink: false } } : { deny: `ENOENT: ${e.path}` },
  )
  on('fs.list', () => ({ value: [] }))
  on('config.list', () => ({
    value: [{ key: 'sounds.enabled', label: 'Sounds', kind: 'boolean', value: enabled, provider: { plugin: 'sounds', tier: 'user' }, isLocked: false }],
  }))
  on('config.set', (_, e) => {
    sets.push(e.value)
    enabled = e.value === true
    return { value: e.value }
  })
  on('classic.Stop', () => ({}))
  on('classic.Notification', () => ({}))
  on('process.run', (_, e) => {
    runs.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return { files, commands, sets, runs }
}

const START = { cwd: 'C:\\work', surface: 'terminal', isInteractive: true } as const
const run = ($: { command: { run: (x: never) => Promise<{ text?: string }> } }, args: string) =>
  $.command.run({ command: 'sound', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } } as never)

test('registers /sound', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  expect(w.commands).toEqual(['sound'])
  expect(w.files.has(SOUNDS)).toBe(true)
})

test('master row follows the file', async ($, on) => {
  const w = world(on, true)
  w.files.set(SOUNDS, showSounds({ ...defaults(), enabled: false }))
  await $.session.start(START)
  expect(w.sets).toEqual([false])
})

test('/sound mute turns the master row off, /sound unmute on', async ($, on) => {
  const w = world(on, true)
  await $.session.start(START)
  expect((await run($ as never, 'mute')).text).toBe('Sounds are off. /sound unmute turns them back on.')
  expect(w.sets).toEqual([false])
  expect((await run($ as never, 'unmute')).text).toBe('Sounds are back on.')
  expect(w.sets).toEqual([false, true])
})

test('/sound app touches neither a bad sounds.json nor the master row', async ($, on) => {
  const w = world(on, true)
  w.files.set(SOUNDS, '{ not json')
  await run($ as never, 'app')
  expect(w.files.get(SOUNDS)).toBe('{ not json')
  expect(w.files.has(`${SOUNDS}.bad`)).toBe(false)
  expect(w.sets).toEqual([])
})

test('the master row writes the file', async ($, on) => {
  const w = world(on, true)
  await $.session.start(START)
  await $.config.set({ key: 'sounds.enabled', value: false } as never)
  expect(parseSounds(w.files.get(SOUNDS) ?? null).sounds.enabled).toBe(false)
})

const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve()
}
const played = (runs: string[][]) => runs.filter(r => r[0] === 'powershell.exe').map(r => r[r.indexOf('-Event') + 1])

test('the turn finishing plays its clip, through the player, not forced', async ($, on) => {
  const w = world(on)
  w.files.set(SOUNDS, showSounds(withEvent(defaults(), 'finished', { on: true, clip: 'a.mp3' })))
  await $.session.start(START)
  await $.classic.Stop({ stop_hook_active: false } as never)
  await settle()
  expect(played(w.runs)).toEqual(['finished'])
  expect(w.runs[0]).not.toContain('-Force')
})

test('a moment that is off spawns nothing', async ($, on) => {
  const w = world(on)
  w.files.set(SOUNDS, showSounds(defaults()))
  await $.session.start(START)
  await $.classic.Stop({ stop_hook_active: false } as never)
  await $.classic.Notification({ message: 'x', notification_type: 'idle_prompt' } as never)
  await settle()
  expect(played(w.runs)).toEqual([])
})

test('a filtered moment plays only on its match', async ($, on) => {
  const w = world(on)
  w.files.set(SOUNDS, showSounds(withEvent(defaults(), 'idle', { on: true, clip: 'a.mp3' })))
  await $.session.start(START)
  await $.classic.Notification({ message: 'x', notification_type: 'permission_prompt' } as never)
  await $.classic.Notification({ message: 'x', notification_type: 'idle_prompt' } as never)
  await settle()
  expect(played(w.runs)).toEqual(['idle'])
})
