import type { AccountId } from './mods/accounts'
import type { Snapshot } from './mods/apply'
import type { ApplyResult, ModsView, ReviewResult } from './mods/service'
import type { Change, View } from './store'

// What the preload hands the window as `window.sounds`, and the IPC channel
// names main and preload agree on.

export type SoundsApi = {
  view(): Promise<View>
  change(c: Change): Promise<View>
  reset(): Promise<View>
  removeMuteFile(): Promise<View>
  /** Opens a folder picker; the view as it stands when nothing is picked. */
  pickFolder(): Promise<View>
  /** Called when the file, the clips or the mute file changed outside the window. */
  onOutsideChange(cb: (v: View) => void): void
  clipUrl(name: string): string
  /** Tells main the window has drawn: the moment rows, and the mod sections of the Mod settings tab. */
  ready(rows: number, modSections: number): void
}

/** `window.mods`: the Mod settings tab. Only apply() writes a settings.json. */
export type ModsApi = {
  view(): Promise<ModsView>
  stage(account: AccountId, mod: string, option: string, value: unknown): Promise<ModsView>
  discard(account?: AccountId): Promise<ModsView>
  review(): Promise<ReviewResult>
  /** Writes what the review returned as `snapshot`, and nothing else. */
  apply(snapshot: Snapshot): Promise<{ result: ApplyResult; view: ModsView }>
}

export const CH = {
  view: 'sounds:view',
  change: 'sounds:change',
  reset: 'sounds:reset',
  removeMuteFile: 'sounds:remove-mute-file',
  pickFolder: 'sounds:pick-folder',
  outsideChange: 'sounds:outside-change',
  ready: 'sounds:ready',
  modsView: 'mods:view',
  modsStage: 'mods:stage',
  modsDiscard: 'mods:discard',
  modsReview: 'mods:review',
  modsApply: 'mods:apply',
} as const

export type { AccountId, ApplyResult, Change, ModsView, ReviewResult, Snapshot, View }
