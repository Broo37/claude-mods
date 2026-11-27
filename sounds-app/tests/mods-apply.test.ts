import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { accountsFor } from '../src/mods/accounts'
import type { Account } from '../src/mods/accounts'
import { applyAll, review } from '../src/mods/apply'
import type { ApplyIo } from '../src/mods/apply'
import type { ModSpec } from '../src/mods/catalog'
import { readStaging, stage } from '../src/mods/staging'

const NOW = new Date(2026, 10, 27, 14, 5, 9)

const catalog: ModSpec[] = [
  {
    name: 'deck',
    folder: 'deck',
    options: {
      motion: { type: 'boolean', title: 'Motion', description: '', default: true },
      panels: { type: 'string', title: 'Panels', description: '', default: 'plan,limits' },
    },
  },
  {
    name: 'status-band',
    folder: 'status-band',
    options: {
      size: { type: 'string', title: 'Size', description: '', default: 'xlarge', options: ['small', 'xlarge'] },
      rows: { type: 'number', title: 'Rows', description: '', default: 2, min: 1, max: 6 },
    },
  },
]

let home = ''
let accounts: Account[]
let staging = ''
let personal = ''
let team = ''

// A settings file as rich as the real ones: everything here but the staged
// option paths must come out of an Apply unchanged.
const rich = () => ({
  model: 'opus',
  permissions: { allow: ['Bash(rg:*)', 'Read'], deny: ['Bash(rm -rf:*)'], defaultMode: 'acceptEdits' },
  hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'node guard.js', timeout: 5 }] }] },
  env: { CLAUDE_CODE_PLUGIN_DIRS: 'D:\\mods\\deck;D:\\mods\\status-band', OTHER: 'ü ✓ "quoted"' },
  enabledPlugins: { 'deck@claude-mods': true, 'status-band@claude-mods': true, 'x@y': false },
  pluginConfigs: {
    'prismantis@elsewhere': { options: { theme: 'dark', n: 3 } },
    'deck@inline': { options: { panels: 'plan' } },
    'deck@claude-mods': { options: { panels: 'plan' }, extra: { keep: [1, 2, { a: null }] } },
  },
  statusLine: { type: 'command', command: 'x', padding: 0 },
  nested: { deep: { deeper: [true, false, 1.5, -2, 'z'] } },
})

const jsonText = (o: unknown, eol = '\n') => `${JSON.stringify(o, null, 2)}\n`.replace(/\n/g, eol)
const readJson = async (p: string) => JSON.parse((await readFile(p, 'utf8')).replace(/^\uFEFF/, ''))
// Apply as the window does it: what the review just showed, and only that.
const applyReviewed = async (now: Date, io?: ApplyIo) => applyAll(accounts, catalog, staging, (await review(accounts, catalog, await readStaging(staging))).snapshot, now, io)
const backupsIn = async (p: string) => (await readdir(join(p, '..'))).filter(n => n.startsWith('settings.json.mods-backup-')).sort()

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'mods-apply-'))
  accounts = accountsFor(home)
  staging = join(home, '.claude', 'mods-app', 'staging.json')
  personal = accounts[0]!.settingsPath
  team = accounts[1]!.settingsPath
  await mkdir(join(home, '.claude-personal'), { recursive: true })
  await mkdir(join(home, '.claude'), { recursive: true })
  await writeFile(personal, jsonText(rich()))
  await writeFile(team, jsonText(rich()))
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

test('applies a boolean and a choice, and empties staging for that account', async () => {
  await stage(staging, 'personal', 'deck@inline', 'motion', false, true)
  await stage(staging, 'personal', 'status-band@inline', 'size', 'small', 'xlarge')
  const r = await review(accounts, catalog, await readStaging(staging))
  expect(r.problems).toEqual([])
  expect(r.rows).toEqual([
    { account: 'personal', mod: 'deck', option: 'motion', from: true, to: false },
    { account: 'personal', mod: 'status-band', option: 'size', from: 'xlarge', to: 'small' },
  ])
  expect(r.snapshot).toEqual({ personal: { 'deck@inline': { motion: false }, 'status-band@inline': { size: 'small' } } })
  const done = await applyAll(accounts, catalog, staging, r.snapshot, NOW)
  expect(done).toEqual({ applied: ['personal'], problems: [] })
  const s = await readJson(personal)
  expect(s.pluginConfigs['deck@inline'].options).toEqual({ panels: 'plan', motion: false })
  expect(s.pluginConfigs['status-band@inline']).toEqual({ options: { size: 'small' } })
  expect((await readStaging(staging)).personal).toEqual({})
  expect(await readFile(team, 'utf8')).toBe(jsonText(rich()))
})

test('nothing outside the option paths differs, and the text is 2-space JSON with a final newline', async () => {
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  await stage(staging, 'team', 'deck@claude-mods', 'panels', 'limits', 'plan')
  await applyReviewed(NOW)
  const after = await readJson(team)
  const want = rich()
  want.pluginConfigs['deck@claude-mods'].options = { panels: 'limits', motion: false } as never
  expect(after).toEqual(want)
  const text = await readFile(team, 'utf8')
  expect(text).toBe(jsonText(after))
})

test('refuses a value not in options; nothing written for that account', async () => {
  await stage(staging, 'team', 'status-band@claude-mods', 'size', 'huge', 'xlarge')
  const before = await readFile(team, 'utf8')
  const r = await review(accounts, catalog, await readStaging(staging))
  expect(r.problems).toHaveLength(1)
  expect(r.problems[0]!.account).toBe('team')
  expect(r.problems[0]!.reason).toContain('huge')
  expect(r.snapshot).toEqual({})
  const done = await applyAll(accounts, catalog, staging, r.snapshot, NOW)
  expect(done).toEqual({ applied: [], problems: [] })
  expect(await readFile(team, 'utf8')).toBe(before)
  expect(await backupsIn(team)).toEqual([])
  expect((await readStaging(staging)).team).toEqual({ 'status-band@claude-mods': { size: 'huge' } })
})

test('refuses a wrong type, a number out of range, an unknown option and a removed mod', async () => {
  for (const [key, option, value] of [
    ['deck@inline', 'motion', 'yes'],
    ['status-band@inline', 'rows', 9],
    ['deck@inline', 'gone', true],
    ['old-mod@inline', 'on', true],
  ] as const) {
    await rm(staging, { force: true })
    await stage(staging, 'personal', key, option, value, undefined)
    const before = await readFile(personal, 'utf8')
    expect((await review(accounts, catalog, await readStaging(staging))).problems).toHaveLength(1)
    const done = await applyReviewed(NOW)
    expect(done.applied).toEqual([])
    expect(await readFile(personal, 'utf8')).toBe(before)
  }
})

test('a broken settings.json: a problem, the file unchanged', async () => {
  await writeFile(team, '{ "model": "opus", ')
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const r = await review(accounts, catalog, await readStaging(staging))
  expect(r.problems).toEqual([{ account: 'team', reason: expect.stringContaining("can't read") }])
  const done = await applyReviewed(NOW)
  expect(done.applied).toEqual([])
  expect(await readFile(team, 'utf8')).toBe('{ "model": "opus", ')
})

test('a missing settings.json is a problem and is not created', async () => {
  await rm(team)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  expect((await review(accounts, catalog, await readStaging(staging))).problems.map(p => p.account)).toEqual(['team'])
  const done = await applyReviewed(NOW)
  expect(done.applied).toEqual([])
  expect(await Bun.file(team).exists()).toBe(false)
})

test('a change made to the file after staging (a new permission) survives', async () => {
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const changed = rich()
  changed.permissions.allow.push('Bash(git status:*)')
  await writeFile(team, jsonText(changed))
  await applyReviewed(NOW)
  const after = await readJson(team)
  expect(after.permissions.allow).toContain('Bash(git status:*)')
  expect(after.pluginConfigs['deck@claude-mods'].options.motion).toBe(false)
})

test('a CRLF file stays CRLF; a BOM stays; an odd key order stays', async () => {
  const odd = { zeta: 1, pluginConfigs: {}, alpha: { b: 1, a: 2 } }
  await writeFile(team, `\uFEFF${jsonText(odd, '\r\n')}`)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  await applyReviewed(NOW)
  const text = await readFile(team, 'utf8')
  expect(text.startsWith('\uFEFF')).toBe(true)
  expect(text.replace(/\r\n/g, '')).not.toContain('\n')
  expect(text.endsWith('}\r\n')).toBe(true)
  expect(Object.keys(JSON.parse(text.slice(1)))).toEqual(['zeta', 'pluginConfigs', 'alpha'])
  expect(Object.keys(JSON.parse(text.slice(1)).alpha)).toEqual(['b', 'a'])
})

test('the backup holds the old text, named by the time', async () => {
  const before = await readFile(team, 'utf8')
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  await applyReviewed(NOW)
  expect(await backupsIn(team)).toEqual(['settings.json.mods-backup-20261127-140509'])
  expect(await readFile(`${team}.mods-backup-20261127-140509`, 'utf8')).toBe(before)
})

test('7 applies leave the newest 5 backups and leave other files alone', async () => {
  const dir = join(team, '..')
  await writeFile(join(dir, 'settings.json.sounds-backup'), 'keep me')
  await writeFile(join(dir, 'settings.json.mods-backup-notes.txt'), 'keep me too')
  for (let i = 0; i < 7; i++) {
    await stage(staging, 'team', 'deck@claude-mods', 'motion', i % 2 === 0 ? false : true, i % 2 === 0 ? true : false)
    const done = await applyReviewed(new Date(2026, 10, 27, 14, 0, i))
    expect(done.applied).toEqual(['team'])
  }
  expect(await backupsIn(team)).toEqual([
    'settings.json.mods-backup-20261127-140002',
    'settings.json.mods-backup-20261127-140003',
    'settings.json.mods-backup-20261127-140004',
    'settings.json.mods-backup-20261127-140005',
    'settings.json.mods-backup-20261127-140006',
    'settings.json.mods-backup-notes.txt',
  ])
  expect(await readFile(join(dir, 'settings.json.sounds-backup'), 'utf8')).toBe('keep me')
})

test('two applies in the same second keep both backups', async () => {
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  await applyReviewed(NOW)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', true, false)
  await applyReviewed(NOW)
  expect(await backupsIn(team)).toHaveLength(2)
})

test('a failure in one account does not block the other', async () => {
  await writeFile(personal, 'not json')
  await stage(staging, 'personal', 'deck@inline', 'motion', false, true)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const r = await review(accounts, catalog, await readStaging(staging))
  expect(r.problems.map(p => p.account)).toEqual(['personal'])
  const done = await applyAll(accounts, catalog, staging, r.snapshot, NOW)
  expect(done).toEqual({ applied: ['team'], problems: [] })
  expect((await readJson(team)).pluginConfigs['deck@claude-mods'].options.motion).toBe(false)
  const left = await readStaging(staging)
  expect(left.personal).toEqual({ 'deck@inline': { motion: false } })
  expect(left.team).toEqual({})
})

test('a value staged again while applying is kept in staging', async () => {
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const { snapshot } = await review(accounts, catalog, await readStaging(staging))
  const pending = applyAll(accounts, catalog, staging, snapshot, NOW)
  await stage(staging, 'team', 'deck@claude-mods', 'panels', 'limits', 'plan')
  await pending
  const left = await readStaging(staging)
  // Either the new edit was applied with the rest, or it is still staged; never lost.
  const after = await readJson(team)
  const panels = after.pluginConfigs['deck@claude-mods'].options.panels
  expect(panels === 'limits' || left.team['deck@claude-mods']?.panels === 'limits').toBe(true)
})

test('check 3 itself: refuses any difference outside the staged paths', async () => {
  const { onlyAt } = await import('../src/mods/apply')
  const at = [['pluginConfigs', 'deck@inline', 'options', 'motion']]
  const old = { model: 'opus', pluginConfigs: { 'deck@inline': { options: { panels: 'p' } } } }
  const ok = { model: 'opus', pluginConfigs: { 'deck@inline': { options: { panels: 'p', motion: false } } } }
  expect(onlyAt(old, ok, [], at)).toBe(true)
  expect(onlyAt({ model: 'opus' }, { model: 'opus', pluginConfigs: { 'deck@inline': { options: { motion: false } } } }, [], at)).toBe(true)
  expect(onlyAt(old, { ...ok, model: 'sonnet' }, [], at)).toBe(false)
  expect(onlyAt(old, { model: 'opus', pluginConfigs: { 'deck@inline': { options: { panels: 'q', motion: false } } } }, [], at)).toBe(false)
  expect(onlyAt(old, { model: 'opus', pluginConfigs: { 'deck@inline': { options: { motion: false } } } }, [], at)).toBe(false)
  expect(onlyAt({ model: 'opus' }, { model: 'opus', pluginConfigs: { 'deck@inline': { options: { motion: false }, x: 1 } } }, [], at)).toBe(false)
  expect(onlyAt({ model: 'opus', permissions: { allow: ['a'] } }, { model: 'opus', permissions: { allow: ['a', 'b'] } }, [], at)).toBe(false)
})

test('a number elsewhere that JSON.parse cannot keep exactly: refused, file unchanged', async () => {
  const text = '{\n  "big": 12345678901234567890,\n  "tiny": 0.10000000000000000555111,\n  "fine": 1.10,\n  "e": 1E3\n}\n'
  await writeFile(team, text)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const r = await review(accounts, catalog, await readStaging(staging))
  expect(r.problems[0]!.reason).toContain('12345678901234567890')
  const done = await applyAll(accounts, catalog, staging, r.snapshot, NOW)
  expect(done.applied).toEqual([])
  expect(await readFile(team, 'utf8')).toBe(text)
})

test('numbers that survive exactly are fine, in any spelling', async () => {
  const text = '{\n  "fine": 1.10,\n  "e": 1E3,\n  "neg": -0.5e-2,\n  "s": "12345678901234567890",\n  "max": 9007199254740991\n}\n'
  await writeFile(team, text)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  expect((await applyReviewed(NOW)).applied).toEqual(['team'])
})

test('a backup that rotation cannot remove does not fail an Apply that was written', async () => {
  const dir = join(team, '..')
  // Older than any real one, and a folder, so removing it fails.
  await mkdir(join(dir, 'settings.json.mods-backup-20000101-000000', 'inside'), { recursive: true })
  for (let i = 2; i <= 6; i++) await writeFile(join(dir, `settings.json.mods-backup-2000010${i}-000000`), "old")
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const done = await applyReviewed(NOW)
  expect(done).toEqual({ applied: ['team'], problems: [] })
  expect((await readJson(team)).pluginConfigs['deck@claude-mods'].options.motion).toBe(false)
})

test('a rename refused once while Claude saves a new permission: the permission survives', async () => {
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const changed = rich()
  changed.permissions.allow.push('Bash(git log:*)')
  let calls = 0
  const { rename } = await import('node:fs/promises')
  const flaky = async (from: string, to: string) => {
    calls += 1
    if (calls === 1) {
      // Claude saves the file while the first rename is refused.
      await writeFile(team, jsonText(changed))
      throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' })
    }
    return rename(from, to)
  }
  const done = await applyReviewed(NOW, { rename: flaky })
  expect(done).toEqual({ applied: ['team'], problems: [] })
  const after = await readJson(team)
  expect(after.permissions.allow).toContain('Bash(git log:*)')
  expect(after.pluginConfigs['deck@claude-mods'].options.motion).toBe(false)
  // The one backup left holds the text with the permission, the one replaced.
  const backups = await backupsIn(team)
  expect(backups).toHaveLength(1)
  expect(await readFile(join(team, '..', backups[0]!), 'utf8')).toBe(jsonText(changed))
  // No temp file is left beside settings.json.
  expect((await readdir(join(team, '..'))).filter(n => n.includes('.tmp-'))).toEqual([])
})

test('an account the review refused is not written, even when its file is fixed before Apply', async () => {
  await writeFile(personal, 'not json')
  await stage(staging, 'personal', 'deck@inline', 'motion', false, true)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const r = await review(accounts, catalog, await readStaging(staging))
  expect(r.problems.map(p => p.account)).toEqual(['personal'])
  expect(Object.keys(r.snapshot)).toEqual(['team'])
  // Fixed by hand while the review panel is open.
  await writeFile(personal, jsonText(rich()))
  const done = await applyAll(accounts, catalog, staging, r.snapshot, NOW)
  expect(done).toEqual({ applied: ['team'], problems: [] })
  expect(await readFile(personal, 'utf8')).toBe(jsonText(rich()))
  expect(await backupsIn(personal)).toEqual([])
  expect((await readStaging(staging)).personal).toEqual({ 'deck@inline': { motion: false } })
})

test('staging that moved since the review: nothing written, review again', async () => {
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const r = await review(accounts, catalog, await readStaging(staging))
  await stage(staging, 'team', 'deck@claude-mods', 'panels', 'limits', 'plan')
  const before = await readFile(team, 'utf8')
  const done = await applyAll(accounts, catalog, staging, r.snapshot, NOW)
  expect(done.applied).toEqual([])
  expect(done.problems).toEqual([{ account: 'team', reason: 'the changes moved since review, review again' }])
  expect(await readFile(team, 'utf8')).toBe(before)
  expect(await backupsIn(team)).toEqual([])
})

test('a value changed in staging since the review is refused too, and an empty snapshot writes nothing', async () => {
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const r = await review(accounts, catalog, await readStaging(staging))
  await stage(staging, 'team', 'deck@claude-mods', 'motion', true, false)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  await stage(staging, 'team', 'deck@claude-mods', 'panels', 'limits', 'plan')
  await stage(staging, 'team', 'deck@claude-mods', 'panels', 'plan', 'plan')
  // Back to what was reviewed: that is fine.
  expect((await applyAll(accounts, catalog, staging, r.snapshot, NOW)).applied).toEqual(['team'])
  await stage(staging, 'personal', 'deck@inline', 'motion', false, true)
  const before = await readFile(personal, 'utf8')
  expect(await applyAll(accounts, catalog, staging, {}, NOW)).toEqual({ applied: [], problems: [] })
  expect(await readFile(personal, 'utf8')).toBe(before)
})

// A file the app can't hand back exactly is refused whole: nothing written,
// no backup, the reason in the review and staging kept.
const refusedWith = async (content: string | Uint8Array, why: string) => {
  await writeFile(team, content)
  await rm(staging, { force: true })
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const r = await review(accounts, catalog, await readStaging(staging))
  expect(r.problems).toEqual([{ account: 'team', reason: expect.stringContaining(why) }])
  expect(r.snapshot).toEqual({})
  // Even a snapshot naming the account (an older review) does not write it.
  const done = await applyAll(accounts, catalog, staging, { team: { 'deck@claude-mods': { motion: false } } }, NOW)
  expect(done.applied).toEqual([])
  expect(done.problems).toEqual([{ account: 'team', reason: expect.stringContaining(why) }])
  expect([...await readFile(team)]).toEqual([...(typeof content === 'string' ? new TextEncoder().encode(content) : content)])
  expect(await backupsIn(team)).toEqual([])
}

test('settings.json that is not valid UTF-8 is refused', async () => {
  const bytes = new Uint8Array([...new TextEncoder().encode('{\n  "name": "caf'), 0xe9, ...new TextEncoder().encode('"\n}\n')])
  await refusedWith(bytes, 'UTF-8')
})

test('a duplicate key in any object is refused, however it is spelled', async () => {
  await refusedWith('{\n  "model": "opus",\n  "model": "sonnet"\n}\n', 'duplicate key "model"')
  await refusedWith('{\n  "a": { "x": 1, "y": [ { "k": 1, "k": 2 } ] }\n}\n', 'duplicate key "k"')
  await refusedWith('{\n  "model": "opus",\n  "\u006dodel": "sonnet"\n}\n', 'duplicate key "model"')
})

test('the same key in different objects, or key-like text in a string, is fine', async () => {
  await writeFile(team, '{\n  "a": { "x": 1 },\n  "b": { "x": 2 },\n  "s": "\\"s\\": 1, \\"a\\": 2",\n  "l": [ { "x": 1 }, { "x": 2 } ]\n}\n')
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  expect((await applyReviewed(NOW)).applied).toEqual(['team'])
})

test('a -0 anywhere is refused; "-0" in a string and -0.5 are fine', async () => {
  await refusedWith('{\n  "n": -0\n}\n', '-0')
  await refusedWith('{\n  "deep": [ 1, -0.0e3 ]\n}\n', '-0')
  await rm(staging, { force: true })
  await writeFile(team, '{\n  "s": "-0",\n  "n": -0.5\n}\n')
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  expect((await applyReviewed(NOW)).applied).toEqual(['team'])
})

test('the backup holds the raw bytes of the file replaced', async () => {
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('{\r\n  "e": "é \u{1F600}"\r\n}\r\n')])
  await writeFile(team, bytes)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  expect((await applyReviewed(NOW)).applied).toEqual(['team'])
  expect(new Uint8Array(await readFile(`${team}.mods-backup-20261127-140509`))).toEqual(bytes)
})

test('Personal and Team pointing at the same settings file: both refused, nothing written', async () => {
  // .claude-personal is a junction to .claude: one file under two names.
  await rm(join(home, '.claude-personal'), { recursive: true, force: true })
  await symlink(join(home, '.claude'), join(home, '.claude-personal'), 'junction')
  await stage(staging, 'personal', 'deck@inline', 'motion', false, true)
  await stage(staging, 'team', 'deck@claude-mods', 'motion', false, true)
  const before = await readFile(team, 'utf8')
  const r = await review(accounts, catalog, await readStaging(staging))
  const same = 'Personal and Team point at the same settings file'
  expect(r.problems).toEqual([
    { account: 'personal', reason: same },
    { account: 'team', reason: same },
  ])
  expect(r.snapshot).toEqual({})
  const forced = { personal: { 'deck@inline': { motion: false } }, team: { 'deck@claude-mods': { motion: false } } }
  const done = await applyAll(accounts, catalog, staging, forced, NOW)
  expect(done).toEqual({ applied: [], problems: [{ account: 'personal', reason: same }, { account: 'team', reason: same }] })
  expect(await readFile(team, 'utf8')).toBe(before)
  expect(await backupsIn(team)).toEqual([])
})

test('a staged option no longer in the catalog: refused, and neither its current nor its staged value is returned', async () => {
  const withSecret = rich()
  ;(withSecret.pluginConfigs['deck@claude-mods'].options as Record<string, unknown>).token = 'hunter2-now'
  await writeFile(team, jsonText(withSecret))
  // Staged while "token" was an option; now it is sensitive, so not in the catalog.
  await stage(staging, 'team', 'deck@claude-mods', 'token', 'hunter2-new', undefined)
  await stage(staging, 'team', 'gone-mod@claude-mods', 'on', 'gone-value', undefined)
  const r = await review(accounts, catalog, await readStaging(staging))
  expect(r.rows).toEqual([
    { account: 'team', mod: 'deck', option: 'token', from: undefined, to: undefined, isGone: true },
    { account: 'team', mod: 'gone-mod@claude-mods', option: 'on', from: undefined, to: undefined, isGone: true },
  ])
  expect(r.problems.map(p => p.account)).toEqual(['team'])
  expect(JSON.stringify(r)).not.toContain('hunter2')
  expect(JSON.stringify(r)).not.toContain('gone-value')
  expect(r.snapshot).toEqual({})
})
