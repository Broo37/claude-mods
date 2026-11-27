import { expect, test } from 'bun:test'
import { join } from 'node:path'

import { accountsFor } from '../src/mods/accounts'
import type { ModSpec } from '../src/mods/catalog'

const home = join('C:', 'Users', 'someone')
const deck: ModSpec = { name: 'deck', folder: 'deck', options: {} }
const [personal, team] = accountsFor(home)

test('two accounts, their files and plugin keys', () => {
  expect(personal!.id).toBe('personal')
  expect(personal!.settingsPath).toBe(join(home, '.claude-personal', 'settings.json'))
  expect(personal!.keyOf('deck')).toBe('deck@inline')
  expect(team!.id).toBe('team')
  expect(team!.settingsPath).toBe(join(home, '.claude', 'settings.json'))
  expect(team!.keyOf('deck')).toBe('deck@claude-mods')
  expect(personal!.label).toBe('Personal')
  expect(team!.label).toBe('Team')
})

test('personal: loaded when a plugin dir ends with the folder, / or \\', () => {
  const env = (dirs: string) => ({ env: { CLAUDE_CODE_PLUGIN_DIRS: dirs } })
  expect(personal!.isLoaded(env('D:\\mods\\spinner;D:\\mods\\deck'), deck)).toBe(true)
  expect(personal!.isLoaded(env('D:/mods/spinner;D:/mods/deck/'), deck)).toBe(true)
  expect(personal!.isLoaded(env('D:\\mods\\deckish;D:\\mods\\my-deck'), deck)).toBe(false)
  expect(personal!.isLoaded(env(''), deck)).toBe(false)
  expect(personal!.isLoaded({}, deck)).toBe(false)
  expect(personal!.isLoaded(null, deck)).toBe(false)
})

test('team: loaded when enabledPlugins says true', () => {
  expect(team!.isLoaded({ enabledPlugins: { 'deck@claude-mods': true } }, deck)).toBe(true)
  expect(team!.isLoaded({ enabledPlugins: { 'deck@claude-mods': false } }, deck)).toBe(false)
  expect(team!.isLoaded({ enabledPlugins: { 'deck@inline': true } }, deck)).toBe(false)
  expect(team!.isLoaded({}, deck)).toBe(false)
})
