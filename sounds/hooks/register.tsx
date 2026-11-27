import type { EngineInterface, Register } from 'claude-code'

import { loadSounds, pathsOf, runSound, startUp } from './command'
import type { Io, Paths } from './command'
import { showSounds } from './settings-file'

// Sounds: every notification sound from one file the player reads on every
// play. The hooks keep firing as Claude Code's own; this mod owns the file,
// the player and the sound lines of this account's settings.json, and /sound.

let paths: Paths | null = null

const ioOf = ($: EngineInterface, p: Paths): Io => ({
  read: path => $.fs.read(path).then(
    text => (typeof text === 'string' ? text : null),
    () => null,
  ),
  write: (path, text) => $.fs.write(path, text),
  exists: path => $.fs.stat(path).then(
    () => true,
    () => false,
  ),
  // The mod API has no delete: the shell's own does it.
  remove: path => $.process.run(['cmd.exe', '/c', 'del', '/f', '/q', path], { timeoutMs: 10_000 }).then(() => undefined),
  list: dir => $.fs.list(dir).then(
    entries => entries.filter(e => e.kind === 'file').map(e => e.name),
    () => [],
  ),
  now: () => Date.now(),
  ask: (question, options) => $.ui.ask(question, { options, header: 'Sound' }),
  play: key =>
    $.process
      .run(['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', p.player, '-Event', key, '-Force'], {
        timeoutMs: 15_000,
      })
      .then(() => undefined),
  // The engine refuses a mod's write to settings.json: the script does it.
  syncHint: syncCommand($),
})

const syncCommand = ($: EngineInterface) => `bun "${$.plugin.root.replace(/\//g, '\\')}\\scripts\\sync-hooks.ts"`

// The master row of /config: `<plugin>.enabled`, keyed `sounds@inline.enabled`
// for a mod loaded from a folder.
async function masterRow($: EngineInterface) {
  const name = $.plugin.name.split('@')[0]
  return (await $.config.list()).find(
    row => row.key.endsWith('.enabled') && (row.provider.plugin.split('@')[0] === name || row.key.split(/[.@]/)[0] === name),
  )
}

// Sets the master row to the file's word, when they differ.
async function followFile($: EngineInterface, enabled: boolean) {
  const row = await masterRow($).catch(() => undefined)
  if (row && row.value !== enabled) await $.config.set({ key: row.key, value: enabled }).catch(() => undefined)
}

async function setUp($: EngineInterface): Promise<Paths> {
  const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME')) || 'C:\\Users\\Default'
  const configDir = (await $.env.get('CLAUDE_CONFIG_DIR')) || `${home}\\.claude`
  return pathsOf(home.replace(/\//g, '\\'), configDir.replace(/\//g, '\\'))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    try {
      paths = await setUp($)
      const io = ioOf($, paths)
      const shipped = await io.read(`${$.plugin.root}/scripts/play-sound.ps1`)
      const { sounds, isHooksStale, wasBad } = await startUp(io, paths, shipped)
      if (wasBad) $.ui.toast('sounds.json could not be read, so every sound was reset to off. /sound shows where the old copy is.')
      await followFile($, sounds.enabled)
      if (isHooksStale) $.ui.toast(`Sound hooks out of date: run ! ${syncCommand($)}`)
    } catch {
      // A start that fails leaves the sounds as they were; /sound says the rest.
    }
    await $.command.register({
      name: 'sound',
      description: 'Sounds: mute for a while, switch moments on or off, pick and test clips',
      argumentHint: '[list|mute [30m|1h]|unmute|on|off|pick|set|test] [moment] [clip]',
    })
    return result
  })

  on('command.run', { command: 'sound' }, async ($, e) => {
    paths ??= await setUp($)
    const io = ioOf($, paths)
    const text = await runSound(io, paths, e.args)
    const sounds = await loadSounds(io, paths)
    await followFile($, sounds.enabled)
    return { text }
  })

  // The master row, changed in the menu: the file takes its word.
  on('config.set', async ($, e, next) => {
    const result = await next(e)
    const name = $.plugin.name.split('@')[0]
    const isOurs = e.provider?.plugin?.split('@')[0] === name || e.key.split(/[.@]/)[0] === name
    if (!e.key.endsWith('.enabled') || !isOurs) return result
    try {
      paths ??= await setUp($)
      const io = ioOf($, paths)
      const sounds = await loadSounds(io, paths)
      if (sounds.enabled !== (e.value === true)) await io.write(paths.sounds, showSounds({ ...sounds, enabled: e.value === true }))
    } catch {
      // The row still changed; the file catches up on the next start.
    }
    return result
  }).catch(($, e, next) => next(e))
}
