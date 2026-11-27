// Puts the sound hook lines of your settings.json in line with sounds.json.
// The sounds mod can't do this itself: Claude Code refuses a mod's write to a
// settings file. Run it yourself, with Bun:
//
//   bun sounds/scripts/sync-hooks.ts            both accounts that exist
//   bun sounds/scripts/sync-hooks.ts <dir> ...  only these config folders
//
// Only lines that call play-sound.ps1 change. The first change to each file is
// backed up as settings.json.sounds-backup. A file that isn't valid JSON is
// left alone.

import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { hooksStale, pathsOf, startUp } from '../hooks/command'
import type { Io } from '../hooks/command'

const home = process.env.USERPROFILE ?? process.env.HOME ?? ''
const given = process.argv.slice(2)
const dirs = (given.length > 0 ? given : [join(home, '.claude'), join(home, '.claude-personal')]).filter(d => existsSync(d))

const io: Io = {
  read: async path => (existsSync(path) ? readFileSync(path, 'utf8') : null),
  write: async (path, text) => writeFileSync(path, text, 'utf8'),
  exists: async path => existsSync(path),
  remove: async path => rmSync(path, { force: true }),
  list: async dir => (existsSync(dir) ? readdirSync(dir) : []),
  now: () => Date.now(),
  ask: async () => {
    throw new Error('nothing to ask here')
  },
  play: async () => undefined,
}

const player = readFileSync(join(import.meta.dir, 'play-sound.ps1'), 'utf8')

for (const dir of dirs) {
  const p = pathsOf(home, dir)
  const before = await hooksStale(io, p, (await startUp({ ...io, syncHint: 'dry' }, p, player)).sounds)
  const { isHooksStale } = await startUp(io, p, player)
  console.log(`${p.settings}: ${before ? (isHooksStale ? 'could not be brought in line' : 'sound hooks updated') : 'already in line'}`)
}
