import { EVENTS, eventOf } from './events'
import type { SoundEvent } from './events'
import { DEFAULT_FOLDER, defaults, withEvent } from './settings-file'
import type { Sounds } from './settings-file'

// The sound lines of a settings.json, and only those. A hook whose command
// does not name play-sound.ps1 is never touched, nor is one this mod can't
// place among its moments.

type Hook = Record<string, unknown> & { command?: unknown }
type Group = Record<string, unknown> & { matcher?: unknown; hooks?: unknown }

const recordOf = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null

const EVENT_LINE = /play-sound\.ps1"?\s+-Event\s+([\w-]+)\s*$/
const PATH_LINE = /play-sound\.ps1"?\s+"([^"]+\.mp3)"\s*$/i

// The moment an old path-style line plays on: the one with the same hook and
// matcher, else, for a line left unnarrowed, the only moment on that hook (an
// account that never narrowed it). A line narrowed some other way is not ours.
function placeOld(hook: string, matcher: unknown): SoundEvent | undefined {
  const m = typeof matcher === 'string' && matcher !== '' && matcher !== '*' ? matcher : undefined
  const exact = EVENTS.find(e => e.hook === hook && e.matcher === m)
  if (exact) return exact
  if (m !== undefined) return undefined
  const onHook = EVENTS.filter(e => e.hook === hook)
  return onHook.length === 1 ? onHook[0] : undefined
}

// Which moment a hook line is ours for, or undefined when it is not ours.
function ownerOf(hook: string, matcher: unknown, line: Hook): { event: SoundEvent; path?: string } | undefined {
  const command = typeof line.command === 'string' ? line.command : ''
  if (!command.includes('play-sound.ps1')) return undefined
  const byEvent = EVENT_LINE.exec(command)
  if (byEvent) {
    const event = eventOf(byEvent[1] ?? '')
    return event && event.hook === hook ? { event } : undefined
  }
  const byPath = PATH_LINE.exec(command)
  if (byPath) {
    const event = placeOld(hook, matcher)
    return event ? { event, path: byPath[1] } : undefined
  }
  return undefined
}

const groupsOf = (settings: unknown): [string, Group[]][] => {
  const hooks = recordOf(recordOf(settings)?.hooks)
  if (!hooks) return []
  return Object.entries(hooks).map(([name, groups]) => [name, Array.isArray(groups) ? (groups as Group[]) : []])
}

const split = (path: string) => {
  const at = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'))
  return { folder: at < 0 ? '' : path.slice(0, at), clip: path.slice(at + 1) }
}

export function oldLines(settings: unknown): Record<string, { clip: string; folder: string }> {
  const found: Record<string, { clip: string; folder: string }> = {}
  for (const [name, groups] of groupsOf(settings)) {
    for (const group of groups) {
      const lines = Array.isArray(group.hooks) ? (group.hooks as Hook[]) : []
      for (const line of lines) {
        const owner = ownerOf(name, group.matcher, line)
        if (owner?.path !== undefined && !(owner.event.key in found)) found[owner.event.key] = split(owner.path)
      }
    }
  }
  return found
}

export function seedFrom(old: Record<string, { clip: string; folder: string }>): Sounds {
  const first = Object.values(old).find(o => o.folder !== '')
  let sounds: Sounds = { ...defaults(), folder: first?.folder ?? DEFAULT_FOLDER }
  for (const [key, { clip }] of Object.entries(old)) sounds = withEvent(sounds, key, { on: true, clip })
  return sounds
}

const lineFor = (key: string, playerPath: string) => ({
  type: 'command',
  command: `& "${playerPath}" -Event ${key}`,
  shell: 'powershell',
  async: true,
})

export function rewriteHooks(settings: unknown, sounds: Sounds, playerPath: string): { settings: unknown; changed: boolean } {
  const top = recordOf(settings)
  if (top === null) return { settings, changed: false }
  if (top.hooks !== undefined && recordOf(top.hooks) === null) return { settings, changed: false }

  const hooks: Record<string, unknown> = {}
  const emptied = new Set<string>()
  for (const [name, value] of Object.entries(recordOf(top.hooks) ?? {})) {
    if (!Array.isArray(value)) {
      hooks[name] = value
      continue
    }
    const kept: unknown[] = []
    for (const group of value as unknown[]) {
      const g = recordOf(group) as Group | null
      if (g === null || !Array.isArray(g.hooks)) {
        kept.push(group)
        continue
      }
      const lines = (g.hooks as Hook[]).filter(line => ownerOf(name, g.matcher, line) === undefined)
      if (lines.length === (g.hooks as Hook[]).length) kept.push(group)
      else if (lines.length > 0) kept.push({ ...g, hooks: lines })
    }
    if (kept.length === 0 && value.length > 0) emptied.add(name)
    hooks[name] = kept
  }

  for (const event of EVENTS) {
    if (event.busy && sounds.events[event.key]?.on !== true) continue
    const group = event.matcher === undefined ? { hooks: [lineFor(event.key, playerPath)] } : { matcher: event.matcher, hooks: [lineFor(event.key, playerPath)] }
    const list = Array.isArray(hooks[event.hook]) ? (hooks[event.hook] as unknown[]) : []
    hooks[event.hook] = [...list, group]
    emptied.delete(event.hook)
  }
  for (const name of emptied) delete hooks[name]

  const next = { ...top, hooks }
  return { settings: next, changed: JSON.stringify(next) !== JSON.stringify(settings) }
}
