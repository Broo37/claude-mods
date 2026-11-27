import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// The mods of this repo whose options the Mod settings tab can set: every
// plugin of .claude-plugin/marketplace.json whose plugin.json declares
// userConfig, read fresh each time so a new mod shows without app changes.
// `sounds` is left out (the Sounds tab's master switch is its one option),
// and so is every `sensitive` option: never shown, never written.

export type OptionSpec = {
  type: 'boolean' | 'string' | 'number'
  title: string
  description: string
  default: unknown
  options?: string[]
  min?: number
  max?: number
}

export type ModSpec = { name: string; folder: string; options: Record<string, OptionSpec> }

const LEFT_OUT = new Set(['sounds'])
const TYPES = new Set(['boolean', 'string', 'number'])

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

async function jsonAt(path: string): Promise<unknown> {
  try {
    return JSON.parse((await readFile(path, 'utf8')).replace(/^﻿/, ''))
  } catch {
    return undefined
  }
}

/** One userConfig entry as the tab knows it; null for sensitive or unknown kinds. */
export function optionOf(raw: unknown): OptionSpec | null {
  if (!isObject(raw) || raw.sensitive === true || typeof raw.type !== 'string' || !TYPES.has(raw.type)) return null
  const spec: OptionSpec = {
    type: raw.type as OptionSpec['type'],
    title: typeof raw.title === 'string' ? raw.title : '',
    description: typeof raw.description === 'string' ? raw.description : '',
    default: raw.default,
  }
  if (Array.isArray(raw.options) && raw.options.every(o => typeof o === 'string')) spec.options = [...raw.options]
  if (typeof raw.min === 'number') spec.min = raw.min
  if (typeof raw.max === 'number') spec.max = raw.max
  return spec
}

// "./deck" → "deck"; anything that isn't a folder of this repo is skipped.
const folderOf = (source: unknown): string | null => {
  if (typeof source !== 'string') return null
  const folder = source.replace(/^\.\//, '').replace(/[\\/]+$/, '')
  return folder !== '' && !/[\\/]/.test(folder) && folder !== '..' && folder !== '.' ? folder : null
}

export async function readCatalog(repoRoot: string): Promise<ModSpec[]> {
  const market = await jsonAt(join(repoRoot, '.claude-plugin', 'marketplace.json'))
  if (!isObject(market) || !Array.isArray(market.plugins)) return []
  const mods: ModSpec[] = []
  for (const entry of market.plugins) {
    if (!isObject(entry) || typeof entry.name !== 'string' || LEFT_OUT.has(entry.name)) continue
    const folder = folderOf(entry.source)
    if (folder === null) continue
    const plugin = await jsonAt(join(repoRoot, folder, '.claude-plugin', 'plugin.json'))
    if (!isObject(plugin) || !isObject(plugin.userConfig)) continue
    const options: Record<string, OptionSpec> = {}
    for (const [key, raw] of Object.entries(plugin.userConfig)) {
      const spec = optionOf(raw)
      if (spec !== null) options[key] = spec
    }
    if (Object.keys(options).length > 0) mods.push({ name: entry.name, folder, options })
  }
  return mods.sort((a, b) => a.name.localeCompare(b.name))
}
