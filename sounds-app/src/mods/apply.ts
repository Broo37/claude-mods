import { readdir, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

import { readText, writeWhole } from '../store'
import type { Account, AccountId } from './accounts'
import type { ModSpec, OptionSpec } from './catalog'
import { isObject, parseJson, same } from './json'
import { readStaging, updateStaging } from './staging'
import type { Staged } from './staging'

// Review & Apply: what the staged changes would do to each account's
// settings.json, and the write itself. An account's file is written only when
// every check passes for it:
//   1. its text parses as JSON;
//   2. each staged value fits its userConfig entry;
//   3. the new object equals the old one except at the staged option paths
//      (pluginConfigs["<key>"].options.<option>);
//   4. the new text parses back to the new object.
// The file is read right before the write and the write is redone on that
// fresh copy if it moved meanwhile; the old text goes to a timestamped backup
// (newest 5 kept); the new text keeps the file's line endings and BOM.

export type ChangeRow = { account: AccountId; mod: string; option: string; from: unknown; to: unknown }
export type Problem = { account: AccountId; reason: string }

type Entry = { key: string; option: string; value: unknown; mod?: ModSpec; spec?: OptionSpec }

const BACKUPS_KEPT = 5

const show = (v: unknown) => (v === undefined ? '(unset)' : JSON.stringify(v))

/** Why a value does not fit its option, or null when it does. */
export function misfit(spec: OptionSpec, value: unknown): string | null {
  switch (spec.type) {
    case 'boolean':
      return typeof value === 'boolean' ? null : `${show(value)} is not on/off`
    case 'string':
      if (typeof value !== 'string') return `${show(value)} is not text`
      if (spec.options !== undefined && !spec.options.includes(value)) return `${show(value)} is not one of ${spec.options.join(', ')}`
      return null
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${show(value)} is not a number`
      if (spec.min !== undefined && value < spec.min) return `${value} is below ${spec.min}`
      if (spec.max !== undefined && value > spec.max) return `${value} is above ${spec.max}`
      return null
  }
}

function entriesOf(account: Account, catalog: ModSpec[], staged: Staged): Entry[] {
  const out: Entry[] = []
  for (const [key, options] of Object.entries(staged[account.id])) {
    const mod = catalog.find(m => account.keyOf(m.name) === key)
    for (const [option, value] of Object.entries(options)) out.push({ key, option, value, mod, spec: mod?.options[option] })
  }
  return out
}

const optionsAt = (settings: unknown, key: string): Record<string, unknown> | undefined => {
  if (!isObject(settings) || !isObject(settings.pluginConfigs)) return undefined
  const config = settings.pluginConfigs[key]
  return isObject(config) && isObject(config.options) ? config.options : undefined
}

/** The value Claude uses now: the one in settings.json, else the default. */
export function currentValue(settings: unknown, key: string, option: string, spec?: OptionSpec): unknown {
  const options = optionsAt(settings, key)
  return options !== undefined && Object.hasOwn(options, option) ? options[option] : spec?.default
}

// Check 3: walks old and new together; a difference is allowed only at a
// staged option path, or as a container the Apply created to hold only those.
export function onlyAt(old: unknown, next: unknown, path: string[], allowed: string[][]): boolean {
  const isStaged = allowed.some(p => p.length === path.length && p.every((x, i) => x === path[i]))
  if (isStaged) return true
  if (same(old, next)) return true
  const isPrefix = allowed.some(p => p.length > path.length && path.every((x, i) => x === p[i]))
  if (!isPrefix || !isObject(next) || (old !== undefined && !isObject(old))) return false
  const before = isObject(old) ? old : {}
  const keys = new Set([...Object.keys(before), ...Object.keys(next)])
  for (const k of keys) {
    if (Object.hasOwn(before, k) && !Object.hasOwn(next, k)) return false
    if (!onlyAt(before[k], next[k], [...path, k], allowed)) return false
  }
  return true
}

type Plan = { problem?: string; text?: string }

// Everything but the write: the four checks on one text of settings.json.
function planFor(text: string | null, isUnreadable: boolean, entries: Entry[]): Plan {
  if (isUnreadable) return { problem: "can't read settings.json right now (another program holds it); try again" }
  if (text === null) return { problem: 'settings.json is not there; start Claude in this account once first' }
  let old: unknown
  try {
    old = parseJson(text)
  } catch {
    return { problem: "can't read settings.json (it isn't valid JSON); fix it first" }
  }
  if (!isObject(old)) return { problem: "can't read settings.json (it isn't a JSON object); fix it first" }

  const misfits: string[] = []
  for (const e of entries) {
    if (e.mod === undefined) misfits.push(`${e.key}: no such mod with options in this repo now`)
    else if (e.spec === undefined) misfits.push(`${e.mod.name} has no option "${e.option}" now`)
    else {
      const why = misfit(e.spec, e.value)
      if (why !== null) misfits.push(`${e.mod.name} · ${e.spec.title || e.option}: ${why}`)
    }
  }
  if (misfits.length > 0) return { problem: misfits.join('; ') }

  const next = structuredClone(old) as Record<string, unknown>
  for (const e of entries) {
    if (next.pluginConfigs === undefined) next.pluginConfigs = {}
    const configs = next.pluginConfigs
    if (!isObject(configs)) return { problem: 'pluginConfigs in settings.json is not an object; fix it first' }
    if (configs[e.key] === undefined) configs[e.key] = {}
    const config = configs[e.key]
    if (!isObject(config)) return { problem: `pluginConfigs["${e.key}"] is not an object; fix it first` }
    if (config.options === undefined) config.options = {}
    if (!isObject(config.options)) return { problem: `pluginConfigs["${e.key}"].options is not an object; fix it first` }
    config.options[e.option] = e.value
  }

  const allowed = entries.map(e => ['pluginConfigs', e.key, 'options', e.option])
  if (!onlyAt(old, next, [], allowed)) return { problem: 'the change would touch more than the staged options; nothing written' }

  const bom = text.startsWith('﻿') ? '﻿' : ''
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const nextText = `${bom}${JSON.stringify(next, null, 2)}\n`.replace(/\n/g, eol)
  let back: unknown
  try {
    back = parseJson(nextText)
  } catch {
    back = undefined
  }
  if (!same(back, next)) return { problem: 'the new text does not read back the same; nothing written' }
  return { text: nextText }
}

export async function review(accounts: Account[], catalog: ModSpec[], staged: Staged): Promise<{ rows: ChangeRow[]; problems: Problem[] }> {
  const rows: ChangeRow[] = []
  const problems: Problem[] = []
  for (const account of accounts) {
    const entries = entriesOf(account, catalog, staged)
    if (entries.length === 0) continue
    const { text, isUnreadable } = await readText(account.settingsPath)
    let settings: unknown
    try {
      settings = text === null ? undefined : parseJson(text)
    } catch {
      settings = undefined
    }
    for (const e of entries) {
      rows.push({ account: account.id, mod: e.mod?.name ?? e.key, option: e.option, from: currentValue(settings, e.key, e.option, e.spec), to: e.value })
    }
    const { problem } = planFor(text, isUnreadable, entries)
    if (problem !== undefined) problems.push({ account: account.id, reason: problem })
  }
  return { rows, problems }
}

const two = (n: number) => String(n).padStart(2, '0')
export const stampOf = (d: Date) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Only names this code makes: <file>.mods-backup-yyyyMMdd-HHmmss[-n].
async function backUp(settingsPath: string, text: string, now: Date) {
  const dir = dirname(settingsPath)
  const file = basename(settingsPath)
  const ours = new RegExp(`^${escape(file)}\\.mods-backup-\\d{8}-\\d{6}(-\\d+)?$`)
  const names = new Set(await readdir(dir))
  const base = `${file}.mods-backup-${stampOf(now)}`
  let name = base
  for (let n = 2; names.has(name); n++) name = `${base}-${n}`
  await writeWhole(join(dir, name), text)
  names.add(name)
  // Oldest first by time, then by the -n of a same-second name.
  const order = (a: string) => {
    const m = /-(\d{8}-\d{6})(?:-(\d+))?$/.exec(a)!
    return `${m[1]}-${(m[2] ?? '1').padStart(6, '0')}`
  }
  const backups = [...names].filter(n => ours.test(n)).sort((a, b) => order(a).localeCompare(order(b)))
  for (const old of backups.slice(0, Math.max(0, backups.length - BACKUPS_KEPT))) await rm(join(dir, old), { force: true })
}

async function applyAccount(account: Account, entries: Entry[], now: Date): Promise<string | null> {
  for (let tries = 0; tries < 3; tries++) {
    const first = await readText(account.settingsPath)
    const plan = planFor(first.text, first.isUnreadable, entries)
    if (plan.problem !== undefined) return plan.problem
    // Read again right before the write; if Claude changed it meanwhile,
    // the change is applied onto that copy instead.
    const fresh = await readText(account.settingsPath)
    if (fresh.text !== first.text || fresh.isUnreadable) continue
    await backUp(account.settingsPath, first.text!, now)
    await writeWhole(account.settingsPath, plan.text!)
    return null
  }
  return 'settings.json kept changing while applying; try again'
}

export async function applyAll(
  accounts: Account[],
  catalog: ModSpec[],
  stagingPath: string,
  now: Date,
): Promise<{ applied: AccountId[]; problems: Problem[] }> {
  const staged = await readStaging(stagingPath)
  const applied: AccountId[] = []
  const problems: Problem[] = []
  const written: { account: AccountId; entries: Entry[] }[] = []
  for (const account of accounts) {
    const entries = entriesOf(account, catalog, staged)
    if (entries.length === 0) continue
    try {
      const problem = await applyAccount(account, entries, now)
      if (problem === null) {
        applied.push(account.id)
        written.push({ account: account.id, entries })
      } else problems.push({ account: account.id, reason: problem })
    } catch (error) {
      problems.push({ account: account.id, reason: `could not write settings.json: ${error instanceof Error ? error.message : String(error)}` })
    }
  }
  // Only what was written leaves staging; a value staged again since stays.
  if (written.length > 0) {
    await updateStaging(stagingPath, s => {
      for (const { account, entries } of written) {
        for (const e of entries) {
          const options = s[account][e.key]
          if (options === undefined || !same(options[e.option], e.value)) continue
          delete options[e.option]
          if (Object.keys(options).length === 0) delete s[account][e.key]
        }
      }
      return s
    })
  }
  return { applied, problems }
}
