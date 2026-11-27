import { randomBytes } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { eventOf } from '../../sounds/hooks/events'
import { defaults, parseDuration, parseSounds, showSounds, withEvent } from '../../sounds/hooks/settings-file'
import type { Sounds } from '../../sounds/hooks/settings-file'

// sounds.json as the window sees it, and every change the window makes to it.
// The file is shared with /sound and the player: each change reads it again,
// applies one change, and writes the whole text through a temp file and a
// rename, so an edit made in between is kept and nobody reads half a file.

export type HooksPaths = { sounds: string; muted: string }

export type Change =
  | { kind: 'event'; key: string; on?: boolean; clip?: string }
  | { kind: 'enabled'; value: boolean }
  /** null: muted until unmuted, i.e. the master switch off. */
  | { kind: 'mute'; duration: string | null }
  | { kind: 'unmute' }
  | { kind: 'folder'; path: string }

export type View = {
  sounds: Sounds
  isBad: boolean
  /**
   * The file is there but could not be read just now (Windows: another
   * process holds it, EBUSY or EPERM). `sounds` are then the defaults, not the
   * user's; no change is made until a read works again.
   */
  isUnreadable: boolean
  clips: string[]
  isFolderMissing: boolean
  isMuteFile: boolean
}

/** Reads a file's text; throws as fs.readFile does. Tests hand in their own. */
export type ReadFile = (path: string) => Promise<string>

const nodeRead: ReadFile = path => readFile(path, 'utf8')

export const pathsFor = (home: string): HooksPaths => ({
  sounds: join(home, '.claude', 'hooks', 'sounds.json'),
  muted: join(home, '.claude', 'hooks', 'sounds.muted'),
})

type Read = { text: string | null; isUnreadable: boolean }

// Only a file that isn't there is missing (text null); any other error is a
// file that can't be read right now, which must never be taken for missing:
// the next change would write the defaults over the user's settings.
export async function readText(path: string, read: ReadFile = nodeRead): Promise<Read> {
  try {
    return { text: await read(path), isUnreadable: false }
  } catch (error) {
    return { text: null, isUnreadable: (error as NodeJS.ErrnoException).code !== 'ENOENT' }
  }
}

const exists = (path: string) => stat(path).then(
  () => true,
  () => false,
)

async function clipsIn(folder: string): Promise<{ clips: string[]; isFolderMissing: boolean }> {
  try {
    const entries = await readdir(folder, { withFileTypes: true })
    const clips = entries
      .filter(e => e.isFile() && e.name.toLowerCase().endsWith('.mp3'))
      .map(e => e.name)
      .sort((a, b) => a.localeCompare(b))
    return { clips, isFolderMissing: false }
  } catch {
    return { clips: [], isFolderMissing: true }
  }
}

async function viewOf(p: HooksPaths, { text, isUnreadable }: Read): Promise<View> {
  const { sounds, isBad } = parseSounds(text)
  return { sounds, isBad, isUnreadable, ...(await clipsIn(sounds.folder)), isMuteFile: await exists(p.muted) }
}

const readable = (text: string): Read => ({ text, isUnreadable: false })

export const readView = async (p: HooksPaths, read?: ReadFile): Promise<View> => viewOf(p, await readText(p.sounds, read))

// Windows refuses a rename onto a file someone else is reading or replacing
// at that instant (EPERM, EBUSY, EACCES); it clears within a few ms.
export const RENAME_TRIES = 10
export const isRetryableRename = (error: unknown) => ['EPERM', 'EBUSY', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')
export const renamePause = (tries: number) => new Promise(r => setTimeout(r, 10 * (tries + 1)))

async function renameRetrying(from: string, to: string) {
  for (let tries = 0; ; tries++) {
    try {
      return await rename(from, to)
    } catch (error) {
      if (tries >= RENAME_TRIES || !isRetryableRename(error)) throw error
      await renamePause(tries)
    }
  }
}

// Every write has its own temp name, so two saves at once never share one.
let writes = 0

export const tempPathFor = (path: string) => {
  writes += 1
  return `${path}.tmp-${process.pid}-${writes}-${randomBytes(4).toString('hex')}`
}

export async function writeWhole(path: string, text: string | Uint8Array) {
  await mkdir(dirname(path), { recursive: true })
  const temp = tempPathFor(path)
  try {
    await writeFile(temp, text, 'utf8')
    await renameRetrying(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
}

/** The sounds after one change; null when the change says nothing to do. */
export function changed(s: Sounds, c: Change, now: number): Sounds | null {
  switch (c.kind) {
    case 'event': {
      if (eventOf(c.key) === undefined) return null
      const edit: { on?: boolean; clip?: string } = {}
      if (typeof c.on === 'boolean') edit.on = c.on
      if (typeof c.clip === 'string') edit.clip = c.clip
      return withEvent(s, c.key, edit)
    }
    case 'enabled':
      return { ...s, enabled: c.value }
    case 'mute': {
      if (c.duration === null) return { ...s, enabled: false }
      const ms = parseDuration(c.duration)
      return ms === null ? null : { ...s, mutedUntil: now + ms }
    }
    case 'unmute':
      return { ...s, enabled: true, mutedUntil: null }
    case 'folder':
      return c.path.trim() === '' ? null : { ...s, folder: c.path }
  }
  return null
}

// This process's changes go one at a time, so two quick clicks each read the
// file the other wrote and neither edit is lost.
let queue: Promise<unknown> = Promise.resolve()
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const done = queue.then(work, work)
  queue = done.catch(() => undefined)
  return done
}

// A bad file is never written over: the window shows it and offers Reset.
// A file that can't be read right now is not written either.
export const applyChange = (p: HooksPaths, c: Change, now: number, read?: ReadFile): Promise<View> => inTurn(() => applyOne(p, c, now, read))

async function applyOne(p: HooksPaths, c: Change, now: number, read?: ReadFile): Promise<View> {
  const got = await readText(p.sounds, read)
  if (got.isUnreadable) return viewOf(p, got)
  const { text } = got
  const { sounds, isBad } = parseSounds(text)
  if (isBad) return viewOf(p, got)
  const next = changed(sounds, c, now)
  if (next === null) return viewOf(p, got)
  const nextText = showSounds(next)
  if (nextText !== text) await writeWhole(p.sounds, nextText)
  return viewOf(p, readable(nextText))
}

// As the mod does: the unreadable text is kept as sounds.json.bad, then the
// defaults go in. A file that reads fine is left alone.
export const resetBad = (p: HooksPaths, read?: ReadFile): Promise<View> => inTurn(() => resetOne(p, read))

async function resetOne(p: HooksPaths, read?: ReadFile): Promise<View> {
  const got = await readText(p.sounds, read)
  const { text } = got
  if (text === null || !parseSounds(text).isBad) return viewOf(p, got)
  await writeWhole(`${p.sounds}.bad`, text)
  const fresh = showSounds(defaults())
  await writeWhole(p.sounds, fresh)
  return viewOf(p, readable(fresh))
}

export async function removeMuteFile(p: HooksPaths): Promise<View> {
  await rm(p.muted, { force: true })
  return readView(p)
}
