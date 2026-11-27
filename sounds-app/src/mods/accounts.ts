import { join } from 'node:path'

import type { ModSpec } from './catalog'
import { isObject } from './json'

// The two Claude accounts whose settings.json the Mod settings tab writes.
// Personal loads this repo's mods as plugin folders (CLAUDE_CODE_PLUGIN_DIRS,
// key <name>@inline); Team installs them from the claude-mods marketplace.

export type AccountId = 'personal' | 'team'

export type Account = {
  id: AccountId
  label: string
  settingsPath: string
  keyOf(name: string): string
  isLoaded(settings: unknown, mod: ModSpec): boolean
}

export const ACCOUNT_IDS: AccountId[] = ['personal', 'team']

const endsWithFolder = (dir: string, folder: string) => {
  const parts = dir.trim().replace(/[\\/]+$/, '').split(/[\\/]/)
  return parts.length > 0 && parts[parts.length - 1]!.toLowerCase() === folder.toLowerCase()
}

export function accountsFor(home: string): Account[] {
  return [
    {
      id: 'personal',
      label: 'Personal',
      settingsPath: join(home, '.claude-personal', 'settings.json'),
      keyOf: name => `${name}@inline`,
      isLoaded(settings, mod) {
        const env = isObject(settings) && isObject(settings.env) ? settings.env : {}
        const dirs = typeof env.CLAUDE_CODE_PLUGIN_DIRS === 'string' ? env.CLAUDE_CODE_PLUGIN_DIRS : ''
        return dirs.split(';').some(d => d.trim() !== '' && endsWithFolder(d, mod.folder))
      },
    },
    {
      id: 'team',
      label: 'Team',
      settingsPath: join(home, '.claude', 'settings.json'),
      keyOf: name => `${name}@claude-mods`,
      isLoaded(settings, mod) {
        const enabled = isObject(settings) && isObject(settings.enabledPlugins) ? settings.enabledPlugins : {}
        return enabled[`${mod.name}@claude-mods`] === true
      },
    },
  ]
}
