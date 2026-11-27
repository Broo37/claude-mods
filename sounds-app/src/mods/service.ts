import { join } from 'node:path'

import { readText } from '../store'
import { accountsFor, ACCOUNT_IDS } from './accounts'
import type { Account, AccountId } from './accounts'
import { applyAll, currentValue, misfit, MOVED, review, snapshotOf } from './apply'
import type { ChangeRow, Problem, Snapshot } from './apply'
import { readCatalog } from './catalog'
import type { ModSpec } from './catalog'
import { parseJson } from './json'
import { discard, readStaging, stage } from './staging'
import type { Staged } from './staging'

// What main hands the Mod settings tab over IPC. Reads the catalog from the
// repo and both settings files fresh on every call; writes only staging,
// except apply(), which goes through the checks in apply.ts.

type PerMod<T> = Record<AccountId, Record<string, T>>

export type ModsView = {
  accounts: { id: AccountId; label: string; settingsPath: string; problem: string | null }[]
  catalog: ModSpec[]
  /** The value Claude uses now, per account, mod and option (the file's, else the default). */
  current: PerMod<Record<string, unknown>>
  loaded: PerMod<boolean>
  keys: PerMod<string>
  /** Staged values of options still in the catalog. */
  staged: Staged
  /** Staged options no longer in the catalog (removed, or now sensitive): names only, never values. */
  stale: { account: AccountId; mod: string; option: string }[]
}

export type ApplyResult = { applied: AccountId[]; problems: Problem[] }
/** `snapshot` goes back to apply() unchanged: what this review would write. */
export type ReviewResult = { rows: ChangeRow[]; problems: Problem[]; snapshot: Snapshot }

export type ModsService = {
  stagingPath: string
  view(): Promise<ModsView>
  stage(account: AccountId, mod: string, option: string, value: unknown): Promise<ModsView>
  discard(account?: AccountId): Promise<ModsView>
  review(): Promise<ReviewResult>
  apply(snapshot: Snapshot, now?: Date): Promise<{ result: ApplyResult; view: ModsView }>
}

type Read = { settings: unknown; problem: string | null }

async function settingsOf(account: Account): Promise<Read> {
  const { text, isUnreadable } = await readText(account.settingsPath)
  if (isUnreadable) return { settings: undefined, problem: `can't read ${account.settingsPath} right now` }
  if (text === null) return { settings: undefined, problem: `${account.settingsPath} is not there` }
  try {
    return { settings: parseJson(text), problem: null }
  } catch {
    return { settings: undefined, problem: `can't read ${account.settingsPath}: it isn't valid JSON; fix it first` }
  }
}

const perMod = <T>(): PerMod<T> => ({ personal: {}, team: {} })

export function modsService(home: string, repoRoot: string): ModsService {
  const accounts = accountsFor(home)
  const stagingPath = join(home, '.claude', 'mods-app', 'staging.json')

  async function view(): Promise<ModsView> {
    const catalog = await readCatalog(repoRoot)
    const current = perMod<Record<string, unknown>>()
    const loaded = perMod<boolean>()
    const keys = perMod<string>()
    const shown: ModsView['accounts'] = []
    for (const account of accounts) {
      const { settings, problem } = await settingsOf(account)
      shown.push({ id: account.id, label: account.label, settingsPath: account.settingsPath, problem })
      for (const mod of catalog) {
        const key = account.keyOf(mod.name)
        keys[account.id][mod.name] = key
        loaded[account.id][mod.name] = problem === null && account.isLoaded(settings, mod)
        current[account.id][mod.name] = Object.fromEntries(Object.entries(mod.options).map(([o, spec]) => [o, currentValue(settings, key, o, spec)]))
      }
    }
    // Only what the catalog still offers goes to the window, values and all.
    const all = await readStaging(stagingPath)
    const staged: Staged = { personal: {}, team: {} }
    const stale: ModsView['stale'] = []
    for (const account of accounts) {
      for (const [key, options] of Object.entries(all[account.id])) {
        const mod = catalog.find(m => account.keyOf(m.name) === key)
        for (const [option, value] of Object.entries(options)) {
          if (mod?.options[option] === undefined) stale.push({ account: account.id, mod: mod?.name ?? key, option })
          else (staged[account.id][key] ??= {})[option] = value
        }
      }
    }
    return { accounts: shown, catalog, current, loaded, keys, staged, stale }
  }

  return {
    stagingPath,
    view,
    async stage(accountId, modName, option, value) {
      const account = accounts.find(a => a.id === accountId)
      const mod = (await readCatalog(repoRoot)).find(m => m.name === modName)
      const spec = mod?.options[option]
      if (account === undefined || mod === undefined || spec === undefined || misfit(spec, value) !== null) return view()
      const { settings, problem } = await settingsOf(account)
      // Only a mod that is on in that account, in a file that reads, is staged.
      if (problem !== null || !account.isLoaded(settings, mod)) return view()
      const key = account.keyOf(mod.name)
      await stage(stagingPath, account.id, key, option, value, currentValue(settings, key, option, spec))
      return view()
    },
    async discard(account) {
      if (account !== undefined && !ACCOUNT_IDS.includes(account)) return view()
      await discard(stagingPath, account)
      return view()
    },
    async review() {
      return review(accounts, await readCatalog(repoRoot), await readStaging(stagingPath))
    },
    async apply(raw, now = new Date()) {
      const snapshot = snapshotOf(raw)
      if (snapshot === null) {
        // Not a review's snapshot: nothing is written; every account with changes is told to review again.
        const staged = await readStaging(stagingPath)
        const problems = ACCOUNT_IDS.filter(id => Object.keys(staged[id]).length > 0).map(account => ({ account, reason: MOVED }))
        return { result: { applied: [], problems }, view: await view() }
      }
      const result = await applyAll(accounts, await readCatalog(repoRoot), stagingPath, snapshot, now)
      return { result, view: await view() }
    },
  }
}
