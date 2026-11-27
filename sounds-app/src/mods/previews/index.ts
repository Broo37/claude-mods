import type { RowsPreview } from './cells'
import { clawdPreview } from './clawd-mods'
import { rainbowPreview } from './rainbow-prompt'
import { spinnerPreview } from './spinner'
import { statusBandPreview } from './status-band'

export type ModPreview = typeof spinnerPreview | RowsPreview

// Live previews in the Mod settings tab, by mod name; a mod without one shows none.
export const PREVIEWS: ReadonlyMap<string, ModPreview> = new Map<string, ModPreview>(
  [spinnerPreview, rainbowPreview, statusBandPreview, clawdPreview].map(preview => [preview.mod, preview]),
)
