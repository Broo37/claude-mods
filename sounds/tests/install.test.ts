import { expect, test } from 'claude-code/testing'

import { oldLines, removeSoundLines, seedFrom } from '../hooks/install'
import { DEFAULT_FOLDER } from '../hooks/settings-file'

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
test('removes every sound line and adds none', () => {
  const { settings, changed } = removeSoundLines(MAIN())
  expect(changed).toBe(true)
  expect(JSON.stringify(settings)).not.toContain('play-sound.ps1')
  expect(hooksOf(settings)).toEqual({ PreToolUse: [GATE, RG] })
})

test('removes -Event lines too', () => {
  const line = { type: 'command', command: `& "${PLAYER}" -Event finished`, shell: 'powershell', async: true }
  const { settings } = removeSoundLines({ hooks: { Stop: [{ hooks: [line] }] } })
  expect(hooksOf(settings)).toEqual({})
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
  expect(hooksOf(removeSoundLines(personal).settings)).toEqual({})
})

test('keeps the safety hooks untouched', () => {
  const { settings } = removeSoundLines(MAIN())
  expect(hooksOf(settings).PreToolUse).toEqual([GATE, RG])
  expect((settings as { model: string }).model).toBe('opus')
})

test('keeps a sibling hook in the same group', () => {
  const sibling = { type: 'command', command: 'echo hi' }
  const input = { hooks: { Stop: [{ hooks: [sibling, old('hutao-yahoo.mp3')] }] } }
  const { settings } = removeSoundLines(input)
  expect(hooksOf(settings).Stop).toEqual([{ hooks: [sibling] }])
})

test('leaves an unknown play-sound line alone', () => {
  const odd = { matcher: 'Read', hooks: [old('akh.mp3')] }
  const unknown = { hooks: [{ type: 'command', command: `& "${PLAYER}" -Event mystery` }] }
  const input = { hooks: { PostToolUse: [odd], Stop: [unknown] } }
  const { settings } = removeSoundLines(input)
  expect(hooksOf(settings).PostToolUse).toEqual([odd])
  expect(hooksOf(settings).Stop?.[0]).toEqual(unknown)
})

test('second run changes nothing', () => {
  const first = removeSoundLines(MAIN()).settings
  const again = removeSoundLines(JSON.parse(JSON.stringify(first)))
  expect(again.changed).toBe(false)
  expect(again.settings).toEqual(first)
})

test('settings with no sound line stay as they are', () => {
  expect(removeSoundLines({ model: 'opus' })).toEqual({ settings: { model: 'opus' }, changed: false })
  expect(removeSoundLines({ hooks: { PreToolUse: [GATE] } }).changed).toBe(false)
})
