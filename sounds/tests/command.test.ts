import { expect, test } from 'claude-code/testing'

import { appDirOf, openSoundsApp, pathsOf, pickClip, runSound, startUp } from '../hooks/command'
import type { Io } from '../hooks/command'
import { parseSounds, showSounds, defaults, withEvent } from '../hooks/settings-file'

const NOW = new Date(2026, 10, 26, 14, 0).getTime()
const P = pathsOf('C:\\Users\\admin', 'C:\\Users\\admin\\.claude')
const CLIPS = 'D:\\Media\\Music\\notification'

const fake = (answers: string[] = []) => {
  const files = new Map<string, string>()
  const played: string[] = []
  const asked: string[][] = []
  const io: Io = {
    read: async path => files.get(path) ?? null,
    write: async (path, text) => void files.set(path, text),
    exists: async path => files.has(path),
    remove: async path => void files.delete(path),
    list: async dir => [...files.keys()].filter(f => f.startsWith(dir + '\\')).map(f => f.slice(dir.length + 1)),
    now: () => NOW,
    ask: async (_q, options) => {
      asked.push([...options])
      const a = answers.shift()
      if (a === undefined) throw new Error('dismissed')
      return a
    },
    play: async key => void played.push(key),
  }
  for (const c of ['bruh.mp3', 'hutao-yahoo.mp3', 'akh.mp3']) files.set(`${CLIPS}\\${c}`, 'x')
  return { io, files, played, asked }
}

const soundsIn = (files: Map<string, string>) => parseSounds(files.get(P.sounds) ?? null).sounds

const OLD_SETTINGS = JSON.stringify({
  model: 'opus',
  hooks: {
    Stop: [{ hooks: [{ type: 'command', command: `& "${P.player}" "${CLIPS}\\hutao-yahoo.mp3"`, shell: 'powershell', async: true }] }],
    PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'python guard.py' }] }],
  },
})

test('seeds the file from old lines on first start', async () => {
  const w = fake()
  w.files.set(P.settings, OLD_SETTINGS)
  await startUp(w.io, P, 'player text')
  const s = soundsIn(w.files)
  expect(s.events.finished).toEqual({ on: true, clip: 'hutao-yahoo.mp3' })
  expect(s.folder).toBe(CLIPS)
  expect(w.files.get(P.player)).toBe('player text')
})

const SYNC = 'bun "C:\\mods\\sounds\\scripts\\sync-hooks.ts"'

test('a mod start leaves settings alone and says the hooks are out of date', async () => {
  const w = fake()
  w.files.set(P.settings, OLD_SETTINGS)
  const io: Io = { ...w.io, syncHint: SYNC }
  const { isHooksStale } = await startUp(io, P, 'p')
  expect(isHooksStale).toBe(true)
  expect(w.files.get(P.settings)).toBe(OLD_SETTINGS)
  expect(w.files.has(P.backup)).toBe(false)
  expect(await runSound(io, P, '')).toContain(
    `This account's settings.json still has its old sound hooks, so sounds play twice. Take them out once with: ! ${SYNC}`,
  )
})

test('a busy moment turns on at once, settings untouched', async () => {
  const w = fake()
  w.files.set(P.settings, '{}')
  w.files.set(P.sounds, showSounds(withEvent(defaults(), 'tool-start', { clip: 'akh.mp3' })))
  const io: Io = { ...w.io, syncHint: SYNC }
  expect(await runSound(io, P, 'on tool-start')).toBe('"Any tool starts" is on.')
  expect(soundsIn(w.files).events['tool-start']).toEqual({ on: true, clip: 'akh.mp3' })
  expect(w.files.get(P.settings)).toBe('{}')
})

test('an account started second still brings its old clips in', async () => {
  const w = fake()
  w.files.set(P.sounds, showSounds(withEvent({ ...defaults(), folder: CLIPS }, 'idle', { on: true, clip: 'akh.mp3' })))
  w.files.set(P.settings, OLD_SETTINGS)
  await startUp(w.io, P, 'p')
  const s = soundsIn(w.files)
  expect(s.events.finished).toEqual({ on: true, clip: 'hutao-yahoo.mp3' })
  expect(s.events.idle).toEqual({ on: true, clip: 'akh.mp3' })
})

test('an old line never overrides a clip already picked', async () => {
  const w = fake()
  w.files.set(P.sounds, showSounds(withEvent({ ...defaults(), folder: CLIPS }, 'finished', { on: false, clip: 'bruh.mp3' })))
  w.files.set(P.settings, OLD_SETTINGS)
  await startUp(w.io, P, 'p')
  expect(soundsIn(w.files).events.finished).toEqual({ on: false, clip: 'bruh.mp3' })
})

test('takes the old sound lines out of settings, once', async () => {
  const w = fake()
  w.files.set(P.settings, OLD_SETTINGS)
  await startUp(w.io, P, 'player text')
  const first = w.files.get(P.settings)
  expect(first).not.toContain('play-sound.ps1')
  expect(first).toContain('python guard.py')
  let writes = 0
  const counting: Io = { ...w.io, write: async (path, text) => { if (path === P.settings) writes++; w.files.set(path, text) } }
  await startUp(counting, P, 'player text')
  expect(writes).toBe(0)
})

test('backs up settings once', async () => {
  const w = fake()
  w.files.set(P.settings, OLD_SETTINGS)
  await startUp(w.io, P, 'p')
  expect(w.files.get(P.backup)).toBe(OLD_SETTINGS)
  await runSound(w.io, P, 'on file-changed')
  expect(w.files.get(P.backup)).toBe(OLD_SETTINGS)
})

test('leaves unreadable settings alone', async () => {
  const w = fake()
  w.files.set(P.settings, '{ broken')
  await startUp(w.io, P, 'p')
  expect(w.files.get(P.settings)).toBe('{ broken')
})

test('keeps a bad sounds file aside and starts from defaults', async () => {
  const w = fake()
  w.files.set(P.sounds, '{oops')
  const { wasBad } = await startUp(w.io, P, 'p')
  expect(wasBad).toBe(true)
  expect(w.files.get(P.sounds + '.bad')).toBe('{oops')
  expect(soundsIn(w.files)).toEqual(defaults())
  expect(await runSound(w.io, P, '')).toContain(
    `sounds.json could not be read, so every moment was reset. Your old copy is ${P.sounds}.bad`,
  )
})

test('mute for an hour', async () => {
  const w = fake()
  expect(await runSound(w.io, P, 'mute 1h')).toBe('Muted until 15:00.')
  expect(soundsIn(w.files).mutedUntil).toBe(NOW + 3_600_000)
  expect(await runSound(w.io, P, 'mute soon')).toBe('Say /sound mute, or /sound mute 30m, 1h or 2h30m.')
  expect(await runSound(w.io, P, 'mute')).toBe('Sounds are off. /sound unmute turns them back on.')
  expect(soundsIn(w.files).enabled).toBe(false)
})

test('unmute clears the mute file', async () => {
  const w = fake()
  w.files.set(P.muted, '')
  await runSound(w.io, P, 'mute 1h')
  expect(await runSound(w.io, P, 'unmute')).toBe('Sounds are back on.')
  expect(w.files.has(P.muted)).toBe(false)
  expect(soundsIn(w.files)).toMatchObject({ enabled: true, mutedUntil: null })
})

test('turning on a moment with no clip points to the picker', async () => {
  const w = fake()
  expect(await runSound(w.io, P, 'on compact-done')).toBe('"Compacting done" is on, but has no clip yet: /sound pick compact-done')
})

test('unknown moment points to /sound list', async () => {
  const w = fake()
  expect(await runSound(w.io, P, 'on nope')).toBe('No moment called "nope". /sound list shows them all.')
  expect(await runSound(w.io, P, 'pick')).toBe('No moment called "". /sound list shows them all.')
})

test('pick pages through clips', async () => {
  const clips = ['a.mp3', 'b.mp3', 'c.mp3', 'd.mp3', 'e.mp3', 'f.mp3', 'g.mp3']
  const asked: string[][] = []
  const answers = ['More clips', 'f.mp3']
  const got = await pickClip(async (_q, options) => (asked.push([...options]), answers.shift() ?? ''), 'Turn finished', clips)
  expect(got).toBe('f.mp3')
  expect(asked).toEqual([
    ['a.mp3', 'b.mp3', 'c.mp3', 'More clips'],
    ['d.mp3', 'e.mp3', 'f.mp3', 'g.mp3'],
  ])
})

test('pick takes a typed clip name, and nothing when dismissed', async () => {
  const clips = ['a.mp3', 'b.mp3', 'c.mp3']
  expect(await pickClip(async () => 'b', 'x', clips)).toBe('b.mp3')
  expect(await pickClip(async () => 'zzz', 'x', clips)).toBeNull()
  expect(await pickClip(async () => { throw new Error('dismissed') }, 'x', clips)).toBeNull()
  expect(await pickClip(async (_q, o) => o[0] ?? '', 'x', ['only.mp3'])).toBe('only.mp3')
})

test('pick sets the clip and turns the moment on', async () => {
  const w = fake(['bruh.mp3'])
  w.files.set(P.sounds, showSounds({ ...defaults(), folder: CLIPS }))
  expect(await runSound(w.io, P, 'pick finished')).toBe('"Turn finished" now plays bruh.mp3.')
  expect(soundsIn(w.files).events.finished).toEqual({ on: true, clip: 'bruh.mp3' })
  expect(w.asked[0]).toEqual(['akh.mp3', 'bruh.mp3', 'hutao-yahoo.mp3'])
})

test('pick keeps a change made to the file while the question was open', async () => {
  const w = fake()
  w.files.set(P.sounds, showSounds({ ...defaults(), folder: CLIPS }))
  const io: Io = {
    ...w.io,
    ask: async () => {
      // the window turns "question" on and the master switch off meanwhile
      const now = parseSounds(w.files.get(P.sounds) ?? null).sounds
      w.files.set(P.sounds, showSounds({ ...withEvent(now, 'question', { on: true, clip: 'akh.mp3' }), enabled: false }))
      return 'bruh.mp3'
    },
  }
  expect(await runSound(io, P, 'pick finished')).toBe('"Turn finished" now plays bruh.mp3.')
  const s = soundsIn(w.files)
  expect(s.events.finished).toEqual({ on: true, clip: 'bruh.mp3' })
  expect(s.events.question).toEqual({ on: true, clip: 'akh.mp3' })
  expect(s.enabled).toBe(false)
})

test('on, off and set each apply their one edit to the file as it is when saving', async () => {
  for (const args of ['on idle', 'off idle', 'set idle akh.mp3']) {
    const w = fake()
    w.files.set(P.sounds, showSounds({ ...defaults(), folder: CLIPS }))
    let reads = 0
    const io: Io = {
      ...w.io,
      read: async path => {
        // after the first read, another writer turns "question" on
        if (path === P.sounds && ++reads === 2) {
          const now = parseSounds(w.files.get(P.sounds) ?? null).sounds
          w.files.set(P.sounds, showSounds(withEvent(now, 'question', { on: true })))
        }
        return w.files.get(path) ?? null
      },
    }
    await runSound(io, P, args)
    expect(soundsIn(w.files).events.question?.on).toBe(true)
  }
})

test('set checks the clip exists', async () => {
  const w = fake()
  w.files.set(P.sounds, showSounds({ ...defaults(), folder: CLIPS }))
  expect(await runSound(w.io, P, 'set idle akh.mp3')).toBe('"Waiting for you, or signed in" now plays akh.mp3.')
  expect(await runSound(w.io, P, 'set idle gone.mp3')).toBe(`No clip called gone.mp3 in ${CLIPS}.`)
})

test('test plays the moment', async () => {
  const w = fake()
  w.files.set(P.sounds, showSounds(withEvent({ ...defaults(), folder: CLIPS }, 'finished', { clip: 'bruh.mp3' })))
  expect(await runSound(w.io, P, 'test finished')).toBe('Playing bruh.mp3.')
  expect(w.played).toEqual(['finished'])
  expect(await runSound(w.io, P, 'test idle')).toBe('"Waiting for you, or signed in" has no clip yet: /sound pick idle')
})

test('marks a missing clip', async () => {
  const w = fake()
  let s = withEvent({ ...defaults(), folder: CLIPS }, 'finished', { on: true, clip: 'bruh.mp3' })
  s = withEvent(s, 'idle', { on: true, clip: 'gone.mp3' })
  w.files.set(P.sounds, showSounds(s))
  expect(await runSound(w.io, P, '')).toBe(
    ['Sounds are on.', '● finished · bruh.mp3', '● idle · gone.mp3 (missing)'].join('\n'),
  )
})

test('status says when muted and when the mute file is there', async () => {
  const w = fake()
  w.files.set(P.sounds, showSounds({ ...defaults(), mutedUntil: NOW + 1_800_000 }))
  w.files.set(P.muted, '')
  expect(await runSound(w.io, P, '')).toBe(
    ['Muted until 14:30.', 'The mute file is there too: /sound unmute removes it.', 'No moment is on. /sound list shows them all.'].join('\n'),
  )
})

test('list shows all 31 moments', async () => {
  const w = fake()
  const text = await runSound(w.io, P, 'list')
  const rows = text.split('\n')
  expect(rows).toHaveLength(31)
  expect(rows[0]).toBe('○ question · Claude asks you a question · no clip')
  expect(rows[30]).toBe('○ message-shown · A message is shown · no clip · busy')
})

test('/sound app says what opening the window said', async () => {
  const w = fake()
  let opened = 0
  const io: Io = {
    ...w.io,
    openApp: async () => {
      opened += 1
      return 'Opening the sounds app.'
    },
  }
  expect(await runSound(io, P, 'app')).toBe('Opening the sounds app.')
  expect(opened).toBe(1)
})

test('/sound app leaves a bad sounds.json exactly as it is, with no .bad', async () => {
  const w = fake()
  w.files.set(P.sounds, '{ not json')
  const io: Io = { ...w.io, openApp: async () => 'Opening the sounds app.' }
  expect(await runSound(io, P, 'app')).toBe('Opening the sounds app.')
  expect(w.files.get(P.sounds)).toBe('{ not json')
  expect(w.files.has(`${P.sounds}.bad`)).toBe(false)
})

test('/sound app without a way to open it says so', async () => {
  const w = fake()
  expect(await runSound(w.io, P, 'app')).toBe('The sounds app opens from Claude Code only.')
})

const ROOT = 'D:/mods/claude-mods/sounds'
const APP = 'D:\\mods\\claude-mods\\sounds-app'

test('the app sits beside the plugin folder', () => {
  expect(appDirOf(ROOT)).toBe(APP)
  expect(appDirOf('D:\\mods\\claude-mods\\sounds\\')).toBe(APP)
})

const PATH_FILE = `${P.hooksDir}\\sounds-app.path`
const REPO = 'D:\\src\\claude-mods\\sounds-app'
const CACHE_ROOT = 'C:\\Users\\admin\\.claude\\plugins\\cache\\claude-mods\\sounds\\0.3.0'
const built = (dir: string) => [`${dir}\\node_modules\\electron\\dist\\electron.exe`, `${dir}\\dist\\main.js`]
const startOf = (dir: string) => [
  'powershell.exe',
  '-NoProfile',
  '-NonInteractive',
  '-Command',
  `Start-Process -FilePath '${dir}\\node_modules\\electron\\dist\\electron.exe' -ArgumentList '"${dir}"'`,
]

// The world openSoundsApp sees: the files there are, and the path file's text.
const opener = (present: string[], pathText: string | null = null) => {
  const started: string[][] = []
  const open = (root: string) =>
    openSoundsApp(
      async path => present.includes(path),
      async argv => void started.push([...argv]),
      root,
      async path => (path === PATH_FILE ? pathText : null),
      PATH_FILE,
    )
  return { open, started }
}

test('the app found beside the plugin folder starts first', async () => {
  const o = opener([...built(APP), ...built(REPO)], REPO)
  expect(await o.open(ROOT)).toBe('Opening the sounds app.')
  expect(o.started).toEqual([startOf(APP)])
})

test('a plugin run from the marketplace cache finds the app through sounds-app.path', async () => {
  for (const text of [REPO, `${REPO}\r\n`, `  ${REPO}  \n`]) {
    const o = opener(built(REPO), text)
    expect(await o.open(CACHE_ROOT)).toBe('Opening the sounds app.')
    expect(o.started).toEqual([startOf(REPO)])
  }
})

test('neither built: the install text names the folder from sounds-app.path', async () => {
  for (const present of [[], [built(REPO)[0]!], [built(REPO)[1]!]]) {
    const o = opener(present, REPO)
    expect(await o.open(CACHE_ROOT)).toBe(`The app isn't installed yet. Run once:\ncd "${REPO}"; bun install; bun run build`)
    expect(o.started).toEqual([])
  }
})

test('neither built and no sounds-app.path: the install text says where in the checkout to build', async () => {
  for (const text of [null, '', '   \n']) {
    const o = opener([], text)
    expect(await o.open(CACHE_ROOT)).toBe(
      "The app isn't installed yet. Run once, inside claude-mods\\sounds-app of your claude-mods checkout:\nbun install; bun run build",
    )
    expect(o.started).toEqual([])
  }
})

test('half-built beside the plugin and no path file: the install text names that folder', async () => {
  for (const present of [[`${APP}\\package.json`], [`${APP}\\package.json`, built(APP)[1]!]]) {
    const o = opener(present)
    expect(await o.open(ROOT)).toBe(`The app isn't installed yet. Run once:\ncd "${APP}"; bun install; bun run build`)
    expect(o.started).toEqual([])
  }
})

test("a quote in the app's path is doubled for PowerShell", async () => {
  const o = opener(built("D:\\Sam's mods\\sounds-app"))
  await o.open("D:\\Sam's mods\\sounds")
  expect(o.started[0]![4]).toBe(
    `Start-Process -FilePath 'D:\\Sam''s mods\\sounds-app\\node_modules\\electron\\dist\\electron.exe' -ArgumentList '"D:\\Sam''s mods\\sounds-app"'`,
  )
})

test('a start that fails says so', async () => {
  const text = await openSoundsApp(
    async () => true,
    async () => {
      throw new Error('no cmd')
    },
    ROOT,
    async () => null,
    PATH_FILE,
  )
  expect(text).toBe('The sounds app could not start: no cmd')
})

test('sounds-app.path sits in the hooks folder', () => {
  expect(P.appPath).toBe('C:\\Users\\admin\\.claude\\hooks\\sounds-app.path')
})
