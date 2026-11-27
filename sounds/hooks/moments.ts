import { EVENTS } from './events'
import { isMutedNow } from './settings-file'
import type { Sounds } from './settings-file'

// Which moments play when a hook fires, as the mod hears it. A moment's
// matcher narrows on the same field a settings hook's matcher would.

/** Every hook a moment plays on, once each: the classic events the mod listens to. */
export const HOOKS: readonly string[] = [...new Set(EVENTS.map(e => e.hook))]

// The field a hook's matcher reads; `tool` is PreToolUse's, which the mod
// hears as a tool call.
const FIELDS = ['tool', 'tool_name', 'notification_type', 'load_reason', 'reason', 'agent_type', 'source', 'trigger'] as const

const targetOf = (input: Record<string, unknown>): string => {
  for (const field of FIELDS) {
    const value = input[field]
    if (typeof value === 'string') return value
  }
  return ''
}

const matches = (matcher: string, target: string) => {
  try {
    return new RegExp(`^(?:${matcher})$`).test(target)
  } catch {
    return false
  }
}

export function momentsFor(hook: string, input: Record<string, unknown>, sounds: Sounds, now: number): string[] {
  if (!sounds.enabled || isMutedNow(sounds, now)) return []
  const target = targetOf(input)
  return EVENTS.filter(e => {
    if (e.hook !== hook) return false
    const one = sounds.events[e.key]
    if (one?.on !== true || one.clip === '') return false
    return e.matcher === undefined || matches(e.matcher, target)
  }).map(e => e.key)
}
