import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { modsService } from '../src/mods/service'
import type { ModsService } from '../src/mods/service'

// The service main hands to IPC, over a temp home and a temp repo.

let home = ''
let repo = ''
let mods: ModsService

const jsonText = (o: unknown) => `${JSON.stringify(o, null, 2)}\n`

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'mods-service-'))
  repo = join(home, 'repo')
  await mkdir(join(repo, '.claude-plugin'), { recursive: true })
  await writeFile(join(repo, '.claude-plugin', 'marketplace.json'), jsonText({ plugins: [{ name: 'deck', source: './deck' }, { name: 'spinner', source: './spinner' }] }))
  for (const [name, userConfig] of [
    ['deck', { motion: { type: 'boolean', title: 'Motion', description: 'Trains move', default: true } }],
    ['spinner', { style: { type: 'string', title: 'Animation', description: '', default: 'equalizer', options: ['equalizer', 'comet'] } }],
  ] as const) {
    await mkdir(join(repo, name, '.claude-plugin'), { recursive: true })
    await writeFile(join(repo, name, '.claude-plugin', 'plugin.json'), jsonText({ name, userConfig }))
  }
  await mkdir(join(home, '.claude-personal'), { recursive: true })
  await mkdir(join(home, '.claude'), { recursive: true })
  await writeFile(join(home, '.claude-personal', 'settings.json'), jsonText({ env: { CLAUDE_CODE_PLUGIN_DIRS: 'D:\\x\\deck' }, pluginConfigs: { 'deck@inline': { options: { motion: false } } } }))
  await writeFile(join(home, '.claude', 'settings.json'), jsonText({ enabledPlugins: { 'deck@claude-mods': true, 'spinner@claude-mods': true } }))
  mods = modsService(home, repo)
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

test('the view: catalog, current values, loaded flags, keys, staging path in .claude/mods-app', async () => {
  const v = await mods.view()
  expect(v.catalog.map(m => m.name)).toEqual(['deck', 'spinner'])
  expect(v.accounts.map(a => [a.id, a.label, a.problem])).toEqual([
    ['personal', 'Personal', null],
    ['team', 'Team', null],
  ])
  expect(v.current.personal.deck).toEqual({ motion: false })
  expect(v.current.team.deck).toEqual({ motion: true })
  expect(v.loaded.personal).toEqual({ deck: true, spinner: false })
  expect(v.loaded.team).toEqual({ deck: true, spinner: true })
  expect(v.keys.personal.deck).toBe('deck@inline')
  expect(v.keys.team.spinner).toBe('spinner@claude-mods')
  expect(mods.stagingPath).toBe(join(home, '.claude', 'mods-app', 'staging.json'))
})

test('stage writes only staging, and compares with the current value', async () => {
  const before = await readFile(join(home, '.claude', 'settings.json'), 'utf8')
  let v = await mods.stage('team', 'spinner', 'style', 'comet')
  expect(v.staged.team).toEqual({ 'spinner@claude-mods': { style: 'comet' } })
  v = await mods.stage('team', 'spinner', 'style', 'equalizer')
  expect(v.staged.team).toEqual({})
  expect(await readFile(join(home, '.claude', 'settings.json'), 'utf8')).toBe(before)
})

test('stage refuses a value that does not fit, a mod not on in that account, an unknown option', async () => {
  expect((await mods.stage('team', 'spinner', 'style', 'pong')).staged.team).toEqual({})
  expect((await mods.stage('personal', 'spinner', 'style', 'comet')).staged.personal).toEqual({})
  expect((await mods.stage('team', 'deck', 'nope', true)).staged.team).toEqual({})
  expect((await mods.stage('team', 'ghost', 'x', true)).staged.team).toEqual({})
})

test('a broken settings.json shows as a problem for its account', async () => {
  await writeFile(join(home, '.claude', 'settings.json'), '{ broken')
  const v = await mods.view()
  expect(v.accounts[1]!.problem).toContain("can't read")
  expect(v.loaded.team).toEqual({ deck: false, spinner: false })
  expect((await mods.stage('team', 'deck', 'motion', false)).staged.team).toEqual({})
})

test('review then apply writes the file and clears staging', async () => {
  await mods.stage('team', 'deck', 'motion', false)
  const r = await mods.review()
  expect(r.rows).toEqual([{ account: 'team', mod: 'deck', option: 'motion', from: true, to: false }])
  expect(r.snapshot).toEqual({ team: { 'deck@claude-mods': { motion: false } } })
  const done = await mods.apply(r.snapshot)
  expect(done.result).toEqual({ applied: ['team'], problems: [] })
  expect(done.view.staged.team).toEqual({})
  expect(done.view.current.team.deck).toEqual({ motion: false })
})

test('discard drops everything staged', async () => {
  await mods.stage('team', 'deck', 'motion', false)
  expect((await mods.discard()).staged).toEqual({ personal: {}, team: {} })
})

test('apply writes only what the review showed; a change staged since is refused', async () => {
  await mods.stage('team', 'deck', 'motion', false)
  const r = await mods.review()
  await mods.stage('team', 'spinner', 'style', 'comet')
  const before = await readFile(join(home, '.claude', 'settings.json'), 'utf8')
  const done = await mods.apply(r.snapshot)
  expect(done.result).toEqual({ applied: [], problems: [{ account: 'team', reason: 'the changes moved since review, review again' }] })
  expect(await readFile(join(home, '.claude', 'settings.json'), 'utf8')).toBe(before)
  expect(done.view.staged.team).toEqual({ 'deck@claude-mods': { motion: false }, 'spinner@claude-mods': { style: 'comet' } })
})

test('apply refuses a snapshot that is not one (from the window): nothing written', async () => {
  await mods.stage('team', 'deck', 'motion', false)
  const before = await readFile(join(home, '.claude', 'settings.json'), 'utf8')
  for (const bad of [null, 'team', [1], { team: 'x' }, { team: { 'deck@claude-mods': 3 } }, { someone: {} }]) {
    const done = await mods.apply(bad as never)
    expect(done.result.applied).toEqual([])
    expect(done.result.problems.map(p => p.reason)).toEqual(['the changes moved since review, review again'])
  }
  expect(await readFile(join(home, '.claude', 'settings.json'), 'utf8')).toBe(before)
})

test('a staged option that is now sensitive: its value never reaches the window', async () => {
  await writeFile(
    join(repo, 'deck', '.claude-plugin', 'plugin.json'),
    jsonText({ name: 'deck', userConfig: { motion: { type: 'boolean', title: 'Motion', description: '', default: true }, token: { type: 'string', title: 'Token', description: '', default: '', sensitive: true } } }),
  )
  await writeFile(join(home, '.claude', 'settings.json'), jsonText({ enabledPlugins: { 'deck@claude-mods': true }, pluginConfigs: { 'deck@claude-mods': { options: { token: 'secret-now' } } } }))
  await mkdir(join(home, '.claude', 'mods-app'), { recursive: true })
  await writeFile(mods.stagingPath, jsonText({ personal: {}, team: { 'deck@claude-mods': { token: 'secret-staged', motion: false } } }))
  const v = await mods.view()
  expect(JSON.stringify(v)).not.toContain('secret')
  expect(v.staged.team).toEqual({ 'deck@claude-mods': { motion: false } })
  expect(v.stale).toEqual([{ account: 'team', mod: 'deck', option: 'token' }])
  const r = await mods.review()
  expect(JSON.stringify(r)).not.toContain('secret')
  expect(r.problems.map(p => p.account)).toEqual(['team'])
  // Discard still clears it.
  expect((await mods.discard('team')).stale).toEqual([])
})
