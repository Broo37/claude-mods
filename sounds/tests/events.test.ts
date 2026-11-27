import { expect, test } from 'claude-code/testing'

import { EVENTS, NEVER, eventOf } from '../hooks/events'

test('offers 31 moments, 6 of them busy', () => {
  expect(EVENTS).toHaveLength(31)
  expect(EVENTS.filter(e => e.busy).map(e => e.key)).toEqual([
    'tool-start',
    'tool-done',
    'tool-failed',
    'tool-batch-done',
    'file-changed',
    'message-shown',
  ])
})

test('keys are unique and kebab-case', () => {
  const keys = EVENTS.map(e => e.key)
  expect(new Set(keys).size).toBe(keys.length)
  for (const k of keys) expect(k).toMatch(/^[a-z]+(-[a-z]+)*$/)
})

test('never offers a hook that takes over a step', () => {
  for (const e of EVENTS) expect(NEVER).not.toContain(e.hook)
})

test('keeps the matchers of the sounds in use today', () => {
  expect(eventOf('question')).toMatchObject({ hook: 'PreToolUse', matcher: 'AskUserQuestion' })
  expect(eventOf('session-end')?.matcher).toBe('logout|prompt_input_exit|resume|clear')
  expect(eventOf('permission')?.matcher).toBe('^(?!AskUserQuestion$).*')
  expect(eventOf('nope')).toBeUndefined()
})
