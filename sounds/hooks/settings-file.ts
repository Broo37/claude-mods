import { EVENTS } from './events'

// sounds.json: the one file the player reads on every play and the mod writes.

export type EventSetting = { on: boolean; clip: string }

export type Sounds = {
  enabled: boolean
  mutedUntil: number | null
  folder: string
  events: Record<string, EventSetting>
}

export const DEFAULT_FOLDER = 'D:\\Media\\Music\\notification'

export const defaults = (): Sounds => ({
  enabled: true,
  mutedUntil: null,
  folder: DEFAULT_FOLDER,
  events: Object.fromEntries(EVENTS.map(e => [e.key, { on: false, clip: '' }])),
})

const recordOf = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

// The file's text, made whole: every event present, unknown ones dropped and
// a value of the wrong type replaced by its default. Text that is not JSON is
// bad, and gives the defaults.
export function parseSounds(text: string | null): { sounds: Sounds; isBad: boolean } {
  if (text === null) return { sounds: defaults(), isBad: false }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { sounds: defaults(), isBad: true }
  }

  const top = recordOf(raw)
  const given = recordOf(top.events)
  const base = defaults()
  const events = Object.fromEntries(
    EVENTS.map(e => {
      const one = recordOf(given[e.key])
      const on = typeof one.on === 'boolean' ? one.on : false
      const clip = typeof one.clip === 'string' && typeof one.on === 'boolean' ? one.clip : ''
      return [e.key, { on, clip }]
    }),
  )

  return {
    sounds: {
      enabled: typeof top.enabled === 'boolean' ? top.enabled : base.enabled,
      mutedUntil: typeof top.mutedUntil === 'number' && Number.isFinite(top.mutedUntil) ? top.mutedUntil : null,
      folder: typeof top.folder === 'string' && top.folder !== '' ? top.folder : base.folder,
      events,
    },
    isBad: false,
  }
}

export const showSounds = (s: Sounds): string => JSON.stringify(s, null, 2) + '\n'

// `30m`, `1h`, `2h30m` in milliseconds; anything else, or nothing at all, is null.
export function parseDuration(word: string): number | null {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?$/.exec(word.trim().toLowerCase())
  if (m === null || (m[1] === undefined && m[2] === undefined)) return null
  const ms = (Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60_000
  return ms > 0 ? ms : null
}

export const isMutedNow = (s: Sounds, now: number): boolean => !s.enabled || (s.mutedUntil !== null && now < s.mutedUntil)

export const withEvent = (s: Sounds, key: string, change: Partial<EventSetting>): Sounds => ({
  ...s,
  events: { ...s.events, [key]: { ...(s.events[key] ?? { on: false, clip: '' }), ...change } },
})
