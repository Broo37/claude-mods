import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { discard, readStaging, stage, stagedCount } from '../src/mods/staging'

let dir = ''
let path = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mods-staging-'))
  path = join(dir, 'mods-app', 'staging.json')
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const exists = (p: string) => Bun.file(p).exists()

test('a missing staging file reads as empty and is not written', async () => {
  expect(await readStaging(path)).toEqual({ personal: {}, team: {} })
  expect(await exists(path)).toBe(false)
})

test('stage, then read back from the file', async () => {
  await stage(path, 'personal', 'deck@inline', 'motion', false, true)
  await stage(path, 'team', 'spinner@claude-mods', 'style', 'comet', 'equalizer')
  const s = await readStaging(path)
  expect(s).toEqual({ personal: { 'deck@inline': { motion: false } }, team: { 'spinner@claude-mods': { style: 'comet' } } })
  expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(s)
  expect(stagedCount(s)).toBe(2)
})

test('staging a value equal to the current one drops the entry', async () => {
  await stage(path, 'personal', 'deck@inline', 'motion', false, true)
  await stage(path, 'personal', 'deck@inline', 'panels', 'plan', 'plan,limits')
  let s = await stage(path, 'personal', 'deck@inline', 'motion', true, true)
  expect(s.personal).toEqual({ 'deck@inline': { panels: 'plan' } })
  s = await stage(path, 'personal', 'deck@inline', 'panels', 'plan,limits', 'plan,limits')
  expect(s.personal).toEqual({})
  expect(await readStaging(path)).toEqual({ personal: {}, team: {} })
})

test('discard one account, then all', async () => {
  await stage(path, 'personal', 'deck@inline', 'motion', false, true)
  await stage(path, 'team', 'deck@claude-mods', 'motion', false, true)
  let s = await discard(path, 'team')
  expect(s).toEqual({ personal: { 'deck@inline': { motion: false } }, team: {} })
  s = await discard(path)
  expect(s).toEqual({ personal: {}, team: {} })
  expect(stagedCount(await readStaging(path))).toBe(0)
})

test('a broken staging file reads as empty and is kept aside as staging.json.bad', async () => {
  await mkdir(join(dir, 'mods-app'), { recursive: true })
  await writeFile(path, '{ "personal": ')
  expect(await readStaging(path)).toEqual({ personal: {}, team: {} })
  expect(await readFile(`${path}.bad`, 'utf8')).toBe('{ "personal": ')
  await stage(path, 'team', 'deck@claude-mods', 'motion', false, true)
  expect((await readStaging(path)).team).toEqual({ 'deck@claude-mods': { motion: false } })
})

test('a staging file of the wrong shape keeps only well-formed entries', async () => {
  await mkdir(join(dir, 'mods-app'), { recursive: true })
  await writeFile(path, JSON.stringify({ personal: { 'a@inline': { x: 1 }, bad: 3 }, team: [], other: {} }))
  expect(await readStaging(path)).toEqual({ personal: { 'a@inline': { x: 1 } }, team: {} })
})

test('quick stages in a row all land', async () => {
  await Promise.all(['a', 'b', 'c', 'd'].map(o => stage(path, 'personal', 'deck@inline', o, 1, 0)))
  expect(stagedCount(await readStaging(path))).toBe(4)
})
