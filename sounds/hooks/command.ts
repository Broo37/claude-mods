import { EVENTS, eventOf } from './events'
import type { SoundEvent } from './events'
import { oldLines, rewriteHooks, seedFrom } from './install'
import { isMutedNow, parseDuration, parseSounds, showSounds, withEvent } from './settings-file'
import type { Sounds } from './settings-file'

// What /sound and the start of a session do, over the few things they touch.
// register.tsx hands in the engine's versions; the tests hand in a fake.

export type Io = {
  read(path: string): Promise<string | null>
  write(path: string, text: string): Promise<void>
  exists(path: string): Promise<boolean>
  remove(path: string): Promise<void>
  /** The names of the files in a folder; none when it can't be read. */
  list(dir: string): Promise<string[]>
  now(): number
  ask(question: string, options: readonly string[]): Promise<string>
  /** Plays a moment's clip now, muted or not. */
  play(key: string): Promise<void>
  /**
   * Set when this Io may not write settings.json (a mod: the engine refuses
   * it): the command that does it instead, to tell the user.
   */
  syncHint?: string
}

export type Paths = { hooksDir: string; player: string; sounds: string; muted: string; settings: string; backup: string }

export function pathsOf(home: string, configDir: string): Paths {
  const hooksDir = `${home}\\.claude\\hooks`
  const settings = `${configDir}\\settings.json`
  return {
    hooksDir,
    player: `${hooksDir}\\play-sound.ps1`,
    sounds: `${hooksDir}\\sounds.json`,
    muted: `${hooksDir}\\sounds.muted`,
    settings,
    backup: `${settings}.sounds-backup`,
  }
}

const MORE = 'More clips'

const settingOf = (s: Sounds, key: string) => s.events[key] ?? { on: false, clip: '' }

// The settings file as it stands, made whole and written back when that
// changed it. Missing, it is seeded from the old sound lines of settings.json;
// unreadable, it is kept aside as sounds.json.bad and started afresh.
export async function loadSounds(io: Io, p: Paths): Promise<Sounds> {
  return (await loadWhole(io, p)).sounds
}

async function loadWhole(io: Io, p: Paths): Promise<{ sounds: Sounds; isBad: boolean }> {
  const text = await io.read(p.sounds)
  let isBad = false
  let sounds: Sounds
  if (text === null) {
    let settings: unknown = {}
    try {
      settings = JSON.parse((await io.read(p.settings)) ?? '{}')
    } catch {
      settings = {}
    }
    sounds = seedFrom(oldLines(settings))
  } else {
    const parsed = parseSounds(text)
    if (parsed.isBad) await io.write(`${p.sounds}.bad`, text)
    isBad = parsed.isBad
    sounds = parsed.sounds
  }
  if (showSounds(sounds) !== text) await io.write(p.sounds, showSounds(sounds))
  return { sounds, isBad }
}

const saveSounds = (io: Io, p: Paths, s: Sounds) => io.write(p.sounds, showSounds(s))

// Whether this account's sound hook lines differ from what the file asks for.
// Settings that can't be read count as in line: nothing would touch them.
export async function hooksStale(io: Io, p: Paths, s: Sounds): Promise<boolean> {
  try {
    return rewriteHooks(JSON.parse((await io.read(p.settings)) ?? '{}'), s, p.player).changed
  } catch {
    return false
  }
}

// Brings this account's sound hook lines in line with the file. Settings that
// can't be read are left exactly as they are, and so is every setting when
// this Io may not write them.
export async function syncSettings(io: Io, p: Paths, s: Sounds): Promise<boolean> {
  if (io.syncHint !== undefined) return false
  const text = await io.read(p.settings)
  let settings: unknown
  try {
    settings = JSON.parse(text ?? '{}')
  } catch {
    return false
  }
  const { settings: next, changed } = rewriteHooks(settings, s, p.player)
  if (!changed) return false
  if (text !== null && !(await io.exists(p.backup))) await io.write(p.backup, text)
  await io.write(p.settings, JSON.stringify(next, null, 2) + '\n')
  return true
}

// `playerText` is the player the mod ships; null when it couldn't be read, so
// the copy in place stays.
export async function startUp(io: Io, p: Paths, playerText: string | null): Promise<{ sounds: Sounds; isHooksStale: boolean; wasBad: boolean }> {
  if (playerText !== null && (await io.read(p.player)) !== playerText) await io.write(p.player, playerText)
  const whole = await loadWhole(io, p)
  let sounds = whole.sounds
  // The file is shared: an account that starts after another still brings in
  // its own old clips, for the moments that have none yet.
  let settings: unknown = {}
  try {
    settings = JSON.parse((await io.read(p.settings)) ?? '{}')
  } catch {
    settings = {}
  }
  let isAdopted = false
  for (const [key, { clip }] of Object.entries(oldLines(settings))) {
    if (settingOf(sounds, key).clip !== '') continue
    sounds = withEvent(sounds, key, { on: true, clip })
    isAdopted = true
  }
  if (isAdopted) await saveSounds(io, p, sounds)
  await syncSettings(io, p, sounds)
  return { sounds, isHooksStale: await hooksStale(io, p, sounds), wasBad: whole.isBad }
}

// Pages the clips through a 2-4 option question: three and "More clips" while
// more than four are left, then the rest. A typed name counts when it is a clip.
export async function pickClip(ask: Io['ask'], label: string, clips: readonly string[]): Promise<string | null> {
  const pages: string[][] = []
  for (let at = 0; at < clips.length; ) {
    const left = clips.length - at
    const size = left > 4 ? 3 : left
    pages.push(clips.slice(at, at + size))
    at += size
  }
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i] ?? []
    const isLast = i === pages.length - 1
    const options = isLast ? (page.length === 1 ? [...page, 'Cancel'] : page) : [...page, MORE]
    const where = pages.length > 1 ? ` (${i + 1} of ${pages.length})` : ''
    let answer: string
    try {
      answer = (await ask(`Which clip for "${label}"?${where}`, options)).trim()
    } catch {
      return null
    }
    if (answer === MORE && !isLast) continue
    if (clips.includes(answer)) return answer
    if (clips.includes(`${answer}.mp3`)) return `${answer}.mp3`
    return null
  }
  return null
}

const hhmm = (ms: number) => {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const clipsIn = async (io: Io, folder: string) =>
  (await io.list(folder)).filter(name => name.toLowerCase().endsWith('.mp3')).sort((a, b) => a.localeCompare(b))

const noMoment = (key: string) => `No moment called "${key}". /sound list shows them all.`

const USAGE =
  '/sound · /sound list · /sound mute [30m|1h] · /sound unmute · /sound on|off <moment> · /sound pick <moment> · /sound set <moment> <clip> · /sound test <moment>'

async function status(io: Io, p: Paths, s: Sounds): Promise<string> {
  const now = io.now()
  const rows = [
    !s.enabled
      ? 'Sounds are off. /sound unmute turns them back on.'
      : s.mutedUntil !== null && now < s.mutedUntil
        ? `Muted until ${hhmm(s.mutedUntil)}.`
        : 'Sounds are on.',
  ]
  if (await io.exists(`${p.sounds}.bad`)) {
    rows.push(`sounds.json could not be read, so every moment was reset. Your old copy is ${p.sounds}.bad (delete it to hide this line).`)
  }
  if (await io.exists(p.muted)) rows.push('The mute file is there too: /sound unmute removes it.')
  if (io.syncHint !== undefined && (await hooksStale(io, p, s))) rows.push(`The sound hooks of this account are out of date. Run once: ! ${io.syncHint}`)
  const clips = new Set(await clipsIn(io, s.folder))
  const on = EVENTS.filter(e => s.events[e.key]?.on)
  if (on.length === 0) rows.push('No moment is on. /sound list shows them all.')
  for (const e of on) {
    const clip = settingOf(s, e.key).clip
    rows.push(`● ${e.key} · ${clip === '' ? 'no clip' : clip}${clip !== '' && !clips.has(clip) ? ' (missing)' : ''}`)
  }
  return rows.join('\n')
}

const listOf = (s: Sounds) =>
  EVENTS.map(e => {
    const one = settingOf(s, e.key)
    return `${one.on ? '●' : '○'} ${e.key} · ${e.label} · ${one.clip === '' ? 'no clip' : one.clip}${e.busy ? ' · busy' : ''}`
  }).join('\n')

// Saves a moment's change, and for a busy one its hook line too.
async function change(io: Io, p: Paths, s: Sounds, e: SoundEvent, edit: { on?: boolean; clip?: string }): Promise<Sounds> {
  const next = withEvent(s, e.key, edit)
  await saveSounds(io, p, next)
  if (e.busy) await syncSettings(io, p, next)
  return next
}

const nextSession = (io: Io, e: SoundEvent) =>
  !e.busy ? '' : io.syncHint !== undefined ? ` Its hook goes in with: ! ${io.syncHint} — then it plays from your next session.` : ' It starts playing from your next session.'

export async function runSound(io: Io, p: Paths, args: string): Promise<string> {
  const [verb = '', key = '', ...rest] = args.trim().split(/\s+/).filter(w => w !== '')
  let s = await loadSounds(io, p)

  switch (verb.toLowerCase()) {
    case '':
      return status(io, p, s)
    case 'list':
      return listOf(s)
    case 'mute': {
      if (key === '') {
        await saveSounds(io, p, { ...s, enabled: false })
        return 'Sounds are off. /sound unmute turns them back on.'
      }
      const ms = parseDuration(key)
      if (ms === null) return 'Say /sound mute, or /sound mute 30m, 1h or 2h30m.'
      const until = io.now() + ms
      await saveSounds(io, p, { ...s, mutedUntil: until })
      return `Muted until ${hhmm(until)}.`
    }
    case 'unmute':
      await saveSounds(io, p, { ...s, enabled: true, mutedUntil: null })
      if (await io.exists(p.muted)) await io.remove(p.muted)
      return 'Sounds are back on.'
  }

  const e = eventOf(key)
  if (e === undefined) return ['on', 'off', 'pick', 'set', 'test'].includes(verb.toLowerCase()) ? noMoment(key) : USAGE
  const label = `"${e.label}"`

  switch (verb.toLowerCase()) {
    case 'on':
      s = await change(io, p, s, e, { on: true })
      return settingOf(s, e.key).clip === '' ? `${label} is on, but has no clip yet: /sound pick ${e.key}` : `${label} is on.${nextSession(io, e)}`
    case 'off':
      await change(io, p, s, e, { on: false })
      return `${label} is off.`
    case 'pick': {
      const clips = await clipsIn(io, s.folder)
      if (clips.length === 0) return `No mp3 files in ${s.folder}.`
      const clip = await pickClip(io.ask, e.label, clips)
      if (clip === null) return 'Nothing picked.'
      await change(io, p, s, e, { on: true, clip })
      return `${label} now plays ${clip}.${nextSession(io, e)}`
    }
    case 'set': {
      const clip = rest.join(' ')
      const clips = await clipsIn(io, s.folder)
      if (!clips.includes(clip)) return `No clip called ${clip} in ${s.folder}.`
      await change(io, p, s, e, { on: true, clip })
      return `${label} now plays ${clip}.${nextSession(io, e)}`
    }
    case 'test': {
      const clip = settingOf(s, e.key).clip
      if (clip === '') return `${label} has no clip yet: /sound pick ${e.key}`
      await io.play(e.key)
      return `Playing ${clip}.`
    }
  }
  return USAGE
}
