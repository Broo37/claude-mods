import type { EngineInterface, Register } from 'claude-code'

import { loadSounds, openSoundsApp, pathsOf, runSound, startUp } from './command'
import type { Io, Paths } from './command'
import { HOOKS, momentsFor } from './moments'
import { parseSounds, showSounds } from './settings-file'

// Sounds: every notification sound from one file, played by this mod itself.
// It hears each hook moment as a classic event, asks sounds.json which clips
// are on, and hands each to the player, which plays it in the background.
// settings.json needs no sound line: the old ones come out with sync-hooks.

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
  play: key => runPlayer($, p, key, true),
  // The engine refuses a mod's write to settings.json: the script does it.
  syncHint: syncCommand($),
  openApp: () =>
    openSoundsApp(
      path => $.fs.stat(path).then(
        () => true,
        () => false,
      ),
      argv =>
        $.process.run(argv, { timeoutMs: 15_000 }).then(r => {
          if (r.exitCode !== 0) throw new Error(r.stderr.trim() || `exit code ${r.exitCode}`)
        }),
      $.plugin.root,
      path => $.fs.read(path).then(
        text => (typeof text === 'string' ? text : null),
        () => null,
      ),
      p.appPath,
    ),
})

const runPlayer = ($: EngineInterface, p: Paths, key: string, isForced: boolean) =>
  $.process
    .run(['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', p.player, '-Event', key, ...(isForced ? ['-Force'] : [])], {
      timeoutMs: 15_000,
    })
    .then(() => undefined)

// The clips a hook moment plays, started and not waited for: the moment goes
// on at once, and a player that fails stays silent.
async function playFor($: EngineInterface, hook: string, e: unknown) {
  paths ??= await setUp($)
  const p = paths
  const text = await $.fs.read(p.sounds).then(
    t => (typeof t === 'string' ? t : null),
    () => null,
  )
  const { sounds, isBad } = parseSounds(text)
  if (text === null || isBad) return
  const input = e !== null && typeof e === 'object' ? (e as Record<string, unknown>) : {}
  for (const key of momentsFor(hook, input, sounds, Date.now())) void runPlayer($, p, key, false).catch(() => undefined)
}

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
      description: 'Sounds: mute for a while, switch moments on or off, pick and test clips, or open the sounds window (/sound app)',
      argumentHint: '[list|mute [30m|1h]|unmute|on|off|pick|set|test|app] [moment] [clip]',
    })
    return result
  })

  on('command.run', { command: 'sound' }, async ($, e) => {
    paths ??= await setUp($)
    const io = ioOf($, paths)
    const text = await runSound(io, paths, e.args)
    // /sound app leaves sounds.json to the window: no repairing load here.
    if (e.args.trim().split(/\s+/)[0]?.toLowerCase() === 'app') return { text }
    const sounds = await loadSounds(io, paths)
    await followFile($, sounds.enabled)
    return { text }
  })

  // Every hook moment, heard after the hooks beneath it. PreToolUse comes as
  // a tool call, which names no hook: the only one that carries `tool`.
  on('classic.*', async ($, e, next) => {
    const result = await next(e as never)
    const input = e as unknown as Record<string, unknown>
    const hook = typeof input.hook_event_name === 'string' ? input.hook_event_name : typeof input.tool === 'string' ? 'PreToolUse' : ''
    if (HOOKS.includes(hook)) void playFor($, hook, input).catch(() => undefined)
    return result
  }).catch(($, e, next) => next(e as never))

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
