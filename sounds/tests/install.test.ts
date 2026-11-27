import { expect, test } from 'claude-code/testing'

import { EVENTS, NEVER } from '../hooks/events'
import { oldLines, rewriteHooks, seedFrom } from '../hooks/install'
import { DEFAULT_FOLDER, defaults, withEvent } from '../hooks/settings-file'

const PLAYER = 'C:\\Users\\admin\\.claude\\hooks\\play-sound.ps1'
const CLIPS = 'D:\\Media\\Music\\notification'

const old = (clip: string) => ({
  type: 'command',
  command: `& "${PLAYER}" "${CLIPS}\\${clip}"`,
  shell: 'powershell',
  async: true,
})

const RG = { matcher: 'Bash|PowerShell|Monitor', hooks: [{ type: 'command', command: 'python -X utf8 -I "C:/Users/admin/.claude/hooks/rg_not_grep.py"', timeout: 10 }] }
const GATE = { matcher: 'Bash|PowerShell', hooks: [{ type: 'command', command: 'python -X utf8 -I "C:/Users/admin/.claude/hooks/geisa_preflight_gate.py"', timeout: 130 }] }

// The hooks of the main account on 2026-11-26: ten sounds and two safety hooks.
const MAIN = () => ({
  model: 'opus',
  hooks: {
    PreToolUse: [{ matcher: 'AskUserQuestion', hooks: [old('ehe-te-nandayo.mp3')] }, GATE, RG],
    Stop: [{ hooks: [old('hutao-yahoo.mp3')] }],
    PermissionRequest: [{ matcher: '^(?!AskUserQuestion$).*', hooks: [old('bruh.mp3')] }],
    StopFailure: [{ hooks: [old('sad-fail-horn.mp3')] }],
    PostToolUseFailure: [{ matcher: 'Bash|PowerShell', hooks: [old('failed.mp3')] }],
    InstructionsLoaded: [{ matcher: 'session_start', hooks: [old('instructionLoaded-1911-reload.mp3')] }],
    Notification: [{ matcher: 'idle_prompt|auth_success', hooks: [old('ok-metal-slug-sound.mp3')] }],
    SessionEnd: [{ matcher: 'logout|prompt_input_exit|resume|clear', hooks: [old('tuwiw.mp3')] }],
    SubagentStart: [{ hooks: [old('saboteurcomics-oh-yeah-407752.mp3')] }],
    SubagentStop: [{ matcher: '.+', hooks: [old('metal-slug-thank-you-tenkiu.mp3')] }],
  },
})

type Group = { matcher?: string; hooks: { command?: string }[] }
const hooksOf = (s: unknown) => (s as { hooks: Record<string, Group[]> }).hooks
const soundKeys = (s: unknown) =>
  Object.values(hooksOf(s))
    .flat()
    .flatMap(g => g.hooks)
    .map(h => /-Event ([\w-]+)$/.exec(h.command ?? '')?.[1])
    .filter((k): k is string => k !== undefined)

test('adds every calm moment and no busy one', () => {
  const { settings } = rewriteHooks({}, defaults(), PLAYER)
  expect(soundKeys(settings).sort()).toEqual(EVENTS.filter(e => !e.busy).map(e => e.key).sort())
  expect(hooksOf(settings).Stop).toEqual([
    { hooks: [{ type: 'command', command: `& "${PLAYER}" -Event finished`, shell: 'powershell', async: true }] },
  ])
})

test('adds a busy moment only when on', () => {
  const { settings } = rewriteHooks({}, withEvent(defaults(), 'tool-start', { on: true }), PLAYER)
  expect(soundKeys(settings)).toContain('tool-start')
  expect(soundKeys(settings)).not.toContain('file-changed')
  const pre = hooksOf(settings).PreToolUse
  expect(pre?.find(g => g.hooks[0]?.command?.endsWith('tool-start'))?.matcher).toBeUndefined()
})

test('converts old lines and keeps their matchers', () => {
  const { settings, changed } = rewriteHooks(MAIN(), defaults(), PLAYER)
  expect(changed).toBe(true)
  const all = JSON.stringify(settings)
  expect(all).not.toContain('.mp3')
  expect(hooksOf(settings).SessionEnd).toEqual([
    { matcher: 'logout|prompt_input_exit|resume|clear', hooks: [{ type: 'command', command: `& "${PLAYER}" -Event session-end`, shell: 'powershell', async: true }] },
  ])
})

test('seeds from old lines', () => {
  const seeded = seedFrom(oldLines(MAIN()))
  const on = Object.entries(seeded.events).filter(([, v]) => v.on)
  expect(on).toHaveLength(10)
  expect(seeded.events.finished).toEqual({ on: true, clip: 'hutao-yahoo.mp3' })
  expect(seeded.events['subagent-done']).toEqual({ on: true, clip: 'metal-slug-thank-you-tenkiu.mp3' })
  expect(seeded.folder).toBe(CLIPS)
  expect(seedFrom({}).folder).toBe(DEFAULT_FOLDER)
})

test('an old line with no matcher maps to the only moment on its hook', () => {
  const personal = { hooks: { PermissionRequest: [{ hooks: [old('bruh.mp3')] }] } }
  expect(oldLines(personal)).toEqual({ permission: { clip: 'bruh.mp3', folder: CLIPS } })
  const { settings } = rewriteHooks(personal, defaults(), PLAYER)
  expect(hooksOf(settings).PermissionRequest).toHaveLength(1)
})

test('keeps the safety hooks untouched', () => {
  const { settings } = rewriteHooks(MAIN(), defaults(), PLAYER)
  expect(hooksOf(settings).PreToolUse?.slice(0, 2)).toEqual([GATE, RG])
  expect((settings as { model: string }).model).toBe('opus')
})

test('keeps a sibling hook in the same group', () => {
  const sibling = { type: 'command', command: 'echo hi' }
  const input = { hooks: { Stop: [{ hooks: [sibling, old('hutao-yahoo.mp3')] }] } }
  const { settings } = rewriteHooks(input, defaults(), PLAYER)
  expect(hooksOf(settings).Stop?.[0]).toEqual({ hooks: [sibling] })
  expect(hooksOf(settings).Stop).toHaveLength(2)
})

test('leaves an unknown play-sound line alone', () => {
  const odd = { matcher: 'Read', hooks: [old('akh.mp3')] }
  const unknown = { hooks: [{ type: 'command', command: `& "${PLAYER}" -Event mystery` }] }
  const input = { hooks: { PostToolUse: [odd], Stop: [unknown] } }
  const { settings } = rewriteHooks(input, defaults(), PLAYER)
  expect(hooksOf(settings).PostToolUse).toEqual([odd])
  expect(hooksOf(settings).Stop?.[0]).toEqual(unknown)
})

test('second run changes nothing', () => {
  const first = rewriteHooks(MAIN(), defaults(), PLAYER).settings
  const again = rewriteHooks(JSON.parse(JSON.stringify(first)), defaults(), PLAYER)
  expect(again.changed).toBe(false)
  expect(again.settings).toEqual(first)
})

test('turning a busy moment off removes its line', () => {
  const on = rewriteHooks({}, withEvent(defaults(), 'file-changed', { on: true }), PLAYER).settings
  const off = rewriteHooks(on, defaults(), PLAYER)
  expect(off.changed).toBe(true)
  expect(hooksOf(off.settings).FileChanged).toBeUndefined()
})

test('never writes a never-offered hook', () => {
  const { settings } = rewriteHooks({}, defaults(), PLAYER)
  for (const name of NEVER) expect(hooksOf(settings)[name]).toBeUndefined()
})
