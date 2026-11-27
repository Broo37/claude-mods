import { readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

import { isRetryableRename, RENAME_TRIES, renamePause, tempPathFor, writeWhole } from '../store'
import { ACCOUNT_IDS } from './accounts'
import type { Account, AccountId } from './accounts'
import type { ModSpec, OptionSpec } from './catalog'
import { duplicateKey, hasNegativeZero, isObject, parseJson, same } from './json'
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
// The new text is written to a temp file, and the file is read again right
// before each rename attempt; if it moved, the whole plan is redone on that
// fresh copy (backup included). The old text goes to a timestamped backup
// (newest 5 kept); the new text keeps the file's line endings and BOM.

/**
 * One staged change. `isGone`: the option is no longer in the catalog (removed,
 * or now sensitive); its values are then neither read nor shown.
 */
export type ChangeRow = { account: AccountId; mod: string; option: string; from: unknown; to: unknown; isGone?: boolean }
export type Problem = { account: AccountId; reason: string }
/**
 * What a review said would be written: only the accounts whose checks passed,
 * each with the exact staged values. Apply writes these and nothing else.
 */
export type Snapshot = Partial<Staged>

export const MOVED = 'the changes moved since review, review again'
export const SAME_FILE = 'Personal and Team point at the same settings file'

// The accounts whose settings.json is, through a link or junction, the same
// file as another account's: neither may be written, as one would undo or
// mix with the other. A path that doesn't resolve counts as itself.
async function sharingAFile(accounts: Account[]): Promise<Set<AccountId>> {
  const real = await Promise.all(accounts.map(a => realpath(a.settingsPath).catch(() => resolve(a.settingsPath))))
  const key = (p: string) => (process.platform === 'win32' ? p.toLowerCase() : p)
  const shared = new Set<AccountId>()
  accounts.forEach((a, i) => {
    if (real.some((p, j) => j !== i && key(p) === key(real[i]!))) shared.add(a.id)
  })
  return shared
}

/** A snapshot as the window sent it back, or null when it isn't one. */
export function snapshotOf(raw: unknown): Snapshot | null {
  if (!isObject(raw)) return null
  const out: Snapshot = {}
  for (const [id, mods] of Object.entries(raw)) {
    if (!(ACCOUNT_IDS as string[]).includes(id) || !isObject(mods)) return null
    for (const options of Object.values(mods)) if (!isObject(options)) return null
    out[id as AccountId] = structuredClone(mods) as Staged[AccountId]
  }
  return out
}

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

function entriesOf(account: Account, catalog: ModSpec[], staged: Snapshot): Entry[] {
  const out: Entry[] = []
  for (const [key, options] of Object.entries(staged[account.id] ?? {})) {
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

// settings.json as bytes: compared and backed up exactly as they are on disk.
type Raw = { bytes: Buffer | null; isUnreadable: boolean }

async function readRaw(path: string): Promise<Raw> {
  try {
    return { bytes: await readFile(path), isUnreadable: false }
  } catch (error) {
    return { bytes: null, isUnreadable: (error as NodeJS.ErrnoException).code !== 'ENOENT' }
  }
}

const sameBytes = (a: Raw, b: Raw) => a.isUnreadable === b.isUnreadable && (a.bytes === null ? b.bytes === null : b.bytes !== null && a.bytes.equals(b.bytes))

// Fatal: a byte that isn't UTF-8 throws instead of turning into U+FFFD, which
// the write would then make permanent. The BOM is kept in the text.
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const decoded = (bytes: Buffer): string | null => {
  try {
    return utf8.decode(bytes)
  } catch {
    return null
  }
}

// A number literal as sign, significant digits and exponent, so "1.10",
// "1.1" and "11e-1" compare equal and "12345678901234567890" does not equal
// what JSON.parse makes of it (12345678901234567000).
function decimalKey(literal: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(literal)
  if (m === null) return literal
  const frac = m[3] ?? ''
  let digits = `${m[2]}${frac}`.replace(/^0+/, '')
  let exp = Number(m[4] ?? 0) - frac.length
  if (digits === '') return '0'
  while (digits.endsWith('0')) {
    digits = digits.slice(0, -1)
    exp += 1
  }
  return `${m[1]}${digits}e${exp}`
}

/** The first number literal of a JSON text that won't be written back exactly, or null. */
export function inexactNumber(text: string): string | null {
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) {
    if (token.startsWith('"')) continue
    const n = Number(token)
    if (!Number.isFinite(n) || decimalKey(String(n)) !== decimalKey(token)) return token
  }
  return null
}

// Everything but the write: the four checks on one copy of settings.json,
// after refusing what can't be handed back exactly (not UTF-8, a duplicate
// key, a -0, a number JSON.parse rounds).
function planFor({ bytes, isUnreadable }: Raw, entries: Entry[]): Plan {
  if (isUnreadable) return { problem: "can't read settings.json right now (another program holds it); try again" }
  if (bytes === null) return { problem: 'settings.json is not there; start Claude in this account once first' }
  const text = decoded(bytes)
  if (text === null) return { problem: "settings.json is not valid UTF-8; this app can't keep it exactly, nothing written" }
  let old: unknown
  try {
    old = parseJson(text)
  } catch {
    return { problem: "can't read settings.json (it isn't valid JSON); fix it first" }
  }
  if (!isObject(old)) return { problem: "can't read settings.json (it isn't a JSON object); fix it first" }
  // Checks 3 and 4 compare parsed values, which can't see a key JSON.parse
  // dropped, a -0 or a number it rounded; writing it back would change the
  // file outside the option paths.
  const twice = duplicateKey(text)
  if (twice !== null) return { problem: `settings.json has a duplicate key "${twice}"; fix it first, nothing written` }
  if (hasNegativeZero(text)) return { problem: 'settings.json holds a -0, which would be written back as 0; nothing written' }
  const inexact = inexactNumber(text)
  if (inexact !== null) return { problem: `settings.json holds a number this app can't keep exactly (${inexact}); nothing written` }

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

  const BOM = String.fromCharCode(0xfeff)
  const bom = text.startsWith(BOM) ? BOM : ''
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

export async function review(accounts: Account[], catalog: ModSpec[], staged: Staged): Promise<{ rows: ChangeRow[]; problems: Problem[]; snapshot: Snapshot }> {
  const rows: ChangeRow[] = []
  const problems: Problem[] = []
  const snapshot: Snapshot = {}
  const shared = await sharingAFile(accounts)
  for (const account of accounts) {
    const entries = entriesOf(account, catalog, staged)
    if (entries.length === 0) continue
    const raw = await readRaw(account.settingsPath)
    const text = raw.bytes === null ? null : decoded(raw.bytes)
    let settings: unknown
    try {
      settings = text === null ? undefined : parseJson(text)
    } catch {
      settings = undefined
    }
    const problem = shared.has(account.id) ? SAME_FILE : planFor(raw, entries).problem
    for (const e of entries) {
      const mod = e.mod?.name ?? e.key
      if (e.spec === undefined) rows.push({ account: account.id, mod, option: e.option, from: undefined, to: undefined, isGone: true })
      else rows.push({ account: account.id, mod, option: e.option, from: currentValue(settings, e.key, e.option, e.spec), to: e.value })
    }
    if (problem !== undefined) problems.push({ account: account.id, reason: problem })
    else snapshot[account.id] = structuredClone(staged[account.id])
  }
  return { rows, problems, snapshot }
}

const two = (n: number) => String(n).padStart(2, '0')
export const stampOf = (d: Date) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// The old text, kept as <file>.mods-backup-yyyyMMdd-HHmmss[-n]; returns its path.
async function backUp(settingsPath: string, bytes: Buffer, now: Date): Promise<string> {
  const dir = dirname(settingsPath)
  const names = new Set(await readdir(dir))
  const base = `${basename(settingsPath)}.mods-backup-${stampOf(now)}`
  let name = base
  for (let n = 2; names.has(name); n++) name = `${base}-${n}`
  await writeWhole(join(dir, name), bytes)
  return join(dir, name)
}

// Keeps the newest 5; only ever removes names this code makes.
async function rotate(settingsPath: string) {
  const dir = dirname(settingsPath)
  const ours = new RegExp(`^${escape(basename(settingsPath))}\\.mods-backup-\\d{8}-\\d{6}(-\\d+)?$`)
  // Oldest first by time, then by the -n of a same-second name.
  const order = (a: string) => {
    const m = /-(\d{8}-\d{6})(?:-(\d+))?$/.exec(a)!
    return `${m[1]}-${(m[2] ?? '1').padStart(6, '0')}`
  }
  const backups = (await readdir(dir)).filter(n => ours.test(n)).sort((a, b) => order(a).localeCompare(order(b)))
  for (const old of backups.slice(0, Math.max(0, backups.length - BACKUPS_KEPT))) {
    // One that can't be removed now (locked, or not a file) is left for a later Apply.
    await rm(join(dir, old), { force: true }).catch(() => undefined)
  }
}

/** The file operations Apply uses; tests hand in a rename that fails. */
export type ApplyIo = { rename?: (from: string, to: string) => Promise<void> }

const PLAN_TRIES = 3

// The new text goes to a temp file first; right before every rename (the
// first and each retry of one Windows refused) settings.json is read again
// and compared with the text the plan was built from. If Claude saved it in
// between, the temp file and the backup go and the whole plan is redone on
// the new text, so nothing Claude wrote is overwritten.
async function applyAccount(account: Account, entries: Entry[], now: Date, io: ApplyIo): Promise<string | null> {
  const move = io.rename ?? rename
  const path = account.settingsPath
  for (let plans = 0; plans < PLAN_TRIES; plans++) {
    const first = await readRaw(path)
    const plan = planFor(first, entries)
    if (plan.problem !== undefined) return plan.problem
    const backup = await backUp(path, first.bytes!, now)
    const temp = tempPathFor(path)
    let isWritten = false
    try {
      await writeFile(temp, plan.text!, 'utf8')
      for (let tries = 0; ; tries++) {
        if (!sameBytes(await readRaw(path), first)) break
        try {
          await move(temp, path)
          isWritten = true
          break
        } catch (error) {
          if (tries >= RENAME_TRIES || !isRetryableRename(error)) throw error
          await renamePause(tries)
        }
      }
    } finally {
      await rm(temp, { force: true })
      if (!isWritten) await rm(backup, { force: true })
    }
    if (!isWritten) continue
    // Written: rotation trouble does not make this Apply a failure.
    await rotate(path).catch(() => undefined)
    return null
  }
  return 'settings.json kept changing while applying; try again'
}

export async function applyAll(
  accounts: Account[],
  catalog: ModSpec[],
  stagingPath: string,
  snapshot: Snapshot,
  now: Date,
  io: ApplyIo = {},
): Promise<{ applied: AccountId[]; problems: Problem[] }> {
  const staged = await readStaging(stagingPath)
  const applied: AccountId[] = []
  const problems: Problem[] = []
  // Staging must still hold exactly what the review showed for every account
  // it would write; otherwise nothing is written and the user reviews again.
  const moved = accounts.filter(a => snapshot[a.id] !== undefined && !same(snapshot[a.id], staged[a.id]))
  if (moved.length > 0) return { applied, problems: moved.map(a => ({ account: a.id, reason: MOVED })) }
  const written: { account: AccountId; entries: Entry[] }[] = []
  const shared = await sharingAFile(accounts)
  for (const account of accounts) {
    const entries = entriesOf(account, catalog, snapshot)
    if (entries.length === 0) continue
    if (shared.has(account.id)) {
      problems.push({ account: account.id, reason: SAME_FILE })
      continue
    }
    try {
      const problem = await applyAccount(account, entries, now, io)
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
