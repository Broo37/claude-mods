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
  /** Tells main the window has drawn, with the number of moment rows. */
  ready(rows: number): void
}

export const CH = {
  view: 'sounds:view',
  change: 'sounds:change',
  reset: 'sounds:reset',
  removeMuteFile: 'sounds:remove-mute-file',
  pickFolder: 'sounds:pick-folder',
  outsideChange: 'sounds:outside-change',
  ready: 'sounds:ready',
} as const

export type { Change, View }
