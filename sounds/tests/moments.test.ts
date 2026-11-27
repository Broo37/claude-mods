import { expect, test } from 'claude-code/testing'

import { HOOKS, momentsFor } from '../hooks/moments'
import { EVENTS } from '../hooks/events'
import { defaults, withEvent } from '../hooks/settings-file'
import type { Sounds } from '../hooks/settings-file'

const NOW = new Date(2026, 10, 27, 10, 0).getTime()

const on = (...keys: string[]): Sounds => keys.reduce((s, key) => withEvent(s, key, { on: true, clip: `${key}.mp3` }), defaults())

test('the turn finishing plays its moment', () => {
  expect(momentsFor('Stop', {}, on('finished'), NOW)).toEqual(['finished'])
})

test('a question plays its moment, and the busy tool moment beside it', () => {
  const s = on('question', 'tool-start')
  expect(momentsFor('PreToolUse', { tool: 'AskUserQuestion' }, s, NOW)).toEqual(['question', 'tool-start'])
  expect(momentsFor('PreToolUse', { tool: 'Bash' }, s, NOW)).toEqual(['tool-start'])
})

test('a permission prompt skips questions', () => {
  const s = on('permission')
  expect(momentsFor('PermissionRequest', { tool_name: 'Bash' }, s, NOW)).toEqual(['permission'])
  expect(momentsFor('PermissionRequest', { tool_name: 'AskUserQuestion' }, s, NOW)).toEqual([])
})

test('a failed command plays for shell tools only, any tool for the busy one', () => {
  const s = on('command-failed', 'tool-failed')
  expect(momentsFor('PostToolUseFailure', { tool_name: 'PowerShell' }, s, NOW)).toEqual(['command-failed', 'tool-failed'])
  expect(momentsFor('PostToolUseFailure', { tool_name: 'Read' }, s, NOW)).toEqual(['tool-failed'])
  expect(momentsFor('PostToolUseFailure', { tool_name: 'BashOutput' }, s, NOW)).toEqual(['tool-failed'])
})

test('filters read the field each hook narrows on', () => {
  const s = on('idle', 'session-end', 'instructions-loaded', 'subagent-done')
  expect(momentsFor('Notification', { notification_type: 'idle_prompt' }, s, NOW)).toEqual(['idle'])
  expect(momentsFor('Notification', { notification_type: 'permission_prompt' }, s, NOW)).toEqual([])
  expect(momentsFor('SessionEnd', { reason: 'other' }, s, NOW)).toEqual([])
  expect(momentsFor('SessionEnd', { reason: 'clear' }, s, NOW)).toEqual(['session-end'])
  expect(momentsFor('InstructionsLoaded', { load_reason: 'nested_traversal' }, s, NOW)).toEqual([])
  expect(momentsFor('SubagentStop', { agent_type: '' }, s, NOW)).toEqual([])
  expect(momentsFor('SubagentStop', { agent_type: 'Explore' }, s, NOW)).toEqual(['subagent-done'])
})

test('nothing plays when off, without a clip, muted or switched off', () => {
  expect(momentsFor('Stop', {}, defaults(), NOW)).toEqual([])
  expect(momentsFor('Stop', {}, withEvent(defaults(), 'finished', { on: true }), NOW)).toEqual([])
  expect(momentsFor('Stop', {}, { ...on('finished'), mutedUntil: NOW + 1000 }, NOW)).toEqual([])
  expect(momentsFor('Stop', {}, { ...on('finished'), mutedUntil: NOW - 1000 }, NOW)).toEqual(['finished'])
  expect(momentsFor('Stop', {}, { ...on('finished'), enabled: false }, NOW)).toEqual([])
})

test('every hook a moment plays on is listened to, once', () => {
  expect([...HOOKS].sort()).toEqual([...new Set(EVENTS.map(e => e.hook))].sort())
})
