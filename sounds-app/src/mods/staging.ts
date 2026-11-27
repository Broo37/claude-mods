import { rename } from 'node:fs/promises'

import { readText, writeWhole } from '../store'
import { ACCOUNT_IDS } from './accounts'
import type { AccountId } from './accounts'
import { isObject, parseJson, same } from './json'

// Option changes the user made in the Mod settings tab and has not applied
// yet: %USERPROFILE%\.claude\mods-app\staging.json, shaped
// { personal: { "<key>": { "<option>": value } }, team: { ... } }.
// Nothing here touches a settings.json; Apply (apply.ts) does that.

export type Staged = Record<AccountId, Record<string, Record<string, unknown>>>

export const emptyStaged = (): Staged => ({ personal: {}, team: {} })

// Only well-formed entries are kept from what the file holds.
function shapeOf(raw: unknown): Staged {
  const s = emptyStaged()
  if (!isObject(raw)) return s
  for (const id of ACCOUNT_IDS) {
    const account = raw[id]
    if (!isObject(account)) continue
    for (const [key, options] of Object.entries(account)) {
      if (isObject(options) && Object.keys(options).length > 0) s[id][key] = { ...options }
    }
  }
  return s
}

async function readOne(path: string): Promise<Staged> {
  const { text, isUnreadable } = await readText(path)
  if (isUnreadable) throw new Error(`can't read ${path} right now`)
  if (text === null) return emptyStaged()
  try {
    return shapeOf(parseJson(text))
  } catch {
    // Kept aside so nothing the user staged is lost unseen; staging restarts empty.
    await rename(path, `${path}.bad`).catch(() => writeWhole(`${path}.bad`, text))
    return emptyStaged()
  }
}

// One change at a time, so quick edits each read the file the other wrote.
let queue: Promise<unknown> = Promise.resolve()
export const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const done = queue.then(work, work)
  queue = done.catch(() => undefined)
  return done
}

const writeStaged = (path: string, s: Staged) => writeWhole(path, `${JSON.stringify(s, null, 2)}\n`)

export const readStaging = (path: string): Promise<Staged> => inTurn(() => readOne(path))

/** Stages one option; a value equal to the current one drops the entry instead. */
export const stage = (path: string, account: AccountId, key: string, option: string, value: unknown, current: unknown): Promise<Staged> =>
  inTurn(async () => {
    const s = await readOne(path)
    const options = { ...(s[account][key] ?? {}) }
    if (same(value, current)) delete options[option]
    else options[option] = value
    if (Object.keys(options).length > 0) s[account][key] = options
    else delete s[account][key]
    await writeStaged(path, s)
    return s
  })

/** Drops what is staged for one account, or for both. */
export const discard = (path: string, account?: AccountId): Promise<Staged> =>
  inTurn(async () => {
    const s = await readOne(path)
    for (const id of account ? [account] : ACCOUNT_IDS) s[id] = {}
    await writeStaged(path, s)
    return s
  })

/** Rewrites staging through a function of what it holds now (used by Apply). */
export const updateStaging = (path: string, edit: (s: Staged) => Staged): Promise<Staged> =>
  inTurn(async () => {
    const s = edit(await readOne(path))
    await writeStaged(path, s)
    return s
  })

export const stagedCount = (s: Staged): number =>
  ACCOUNT_IDS.reduce((n, id) => n + Object.values(s[id]).reduce((m, options) => m + Object.keys(options).length, 0), 0)
