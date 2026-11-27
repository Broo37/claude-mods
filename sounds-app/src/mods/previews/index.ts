import { spinnerPreview } from './spinner'

// Live previews in the Mod settings tab, by mod name. Only spinner has one.
export const PREVIEWS: ReadonlyMap<string, typeof spinnerPreview> = new Map([[spinnerPreview.mod, spinnerPreview]])
