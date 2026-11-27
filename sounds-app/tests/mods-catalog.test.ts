import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { readCatalog } from '../src/mods/catalog'

let repo = ''

beforeEach(async () => {
  repo = await mkdtemp(join(tmpdir(), 'mods-catalog-'))
})

afterEach(async () => {
  await rm(repo, { recursive: true, force: true })
})

async function plugin(folder: string, json: unknown) {
  await mkdir(join(repo, folder, '.claude-plugin'), { recursive: true })
  await writeFile(join(repo, folder, '.claude-plugin', 'plugin.json'), JSON.stringify(json))
}

async function market(entries: { name: string; source: string }[]) {
  await mkdir(join(repo, '.claude-plugin'), { recursive: true })
  await writeFile(join(repo, '.claude-plugin', 'marketplace.json'), JSON.stringify({ name: 'claude-mods', plugins: entries }))
}

const flag = (title: string) => ({ type: 'boolean', title, description: `${title} on or off`, default: true })

test('only mods with userConfig, sounds left out, sorted by name', async () => {
  await plugin('zeta', { name: 'zeta', userConfig: { on: flag('On') } })
  await plugin('alpha', { name: 'alpha', userConfig: { on: flag('On') } })
  await plugin('plain', { name: 'plain' })
  await plugin('empty', { name: 'empty', userConfig: {} })
  await plugin('sounds', { name: 'sounds', userConfig: { enabled: flag('Sounds') } })
  await market(['zeta', 'alpha', 'plain', 'empty', 'sounds'].map(n => ({ name: n, source: `./${n}` })))
  const mods = await readCatalog(repo)
  expect(mods.map(m => m.name)).toEqual(['alpha', 'zeta'])
  expect(mods[0]!.folder).toBe('alpha')
})

test('a sensitive option is dropped; a mod left with none is left out', async () => {
  await plugin('a', { name: 'a', userConfig: { token: { ...flag('Token'), type: 'string', sensitive: true }, on: flag('On') } })
  await plugin('b', { name: 'b', userConfig: { token: { type: 'string', title: 'T', description: '', sensitive: true } } })
  await market([{ name: 'a', source: './a' }, { name: 'b', source: './b' }])
  const mods = await readCatalog(repo)
  expect(mods.map(m => m.name)).toEqual(['a'])
  expect(Object.keys(mods[0]!.options)).toEqual(['on'])
})

test('options, min and max are carried', async () => {
  await plugin('m', {
    name: 'm',
    userConfig: {
      size: { type: 'string', title: 'Size', description: 'How big', default: 'small', options: ['small', 'large'] },
      rows: { type: 'number', title: 'Rows', description: 'How many', default: 3, min: 1, max: 9 },
    },
  })
  await market([{ name: 'm', source: './m' }])
  const [m] = await readCatalog(repo)
  expect(m!.options.size).toEqual({ type: 'string', title: 'Size', description: 'How big', default: 'small', options: ['small', 'large'] })
  expect(m!.options.rows).toEqual({ type: 'number', title: 'Rows', description: 'How many', default: 3, min: 1, max: 9 })
})

test('a missing or broken plugin.json is skipped, not a crash', async () => {
  await plugin('ok', { name: 'ok', userConfig: { on: flag('On') } })
  await mkdir(join(repo, 'broken', '.claude-plugin'), { recursive: true })
  await writeFile(join(repo, 'broken', '.claude-plugin', 'plugin.json'), '{ nope')
  await market([{ name: 'gone', source: './gone' }, { name: 'broken', source: './broken' }, { name: 'ok', source: './ok' }])
  expect((await readCatalog(repo)).map(m => m.name)).toEqual(['ok'])
})

test('no marketplace.json: an empty catalog', async () => {
  expect(await readCatalog(repo)).toEqual([])
})

test('the real repo lists our five mods (read only)', async () => {
  const mods = await readCatalog(join(import.meta.dir, '..', '..'))
  expect(mods.map(m => m.name)).toEqual(['clawd-mods', 'deck', 'rainbow-prompt', 'spinner', 'status-band'])
})
