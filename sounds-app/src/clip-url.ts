import { join } from 'node:path'

// The clip:// protocol serves one thing: an .mp3 that sits directly in the
// clips folder. A name is a bare file name; anything that could step out of
// the folder (a separator, a drive, `..`) or isn't an mp3 is refused.

export { CLIP_SCHEME, clipNameOf, clipUrlOf } from './clip-link'

export function resolveClip(folder: string, name: string): string | null {
  if (folder === '' || name === '' || name !== name.trim()) return null
  if (/[\\/:\0]/.test(name) || /[\x00-\x1f]/.test(name)) return null
  if (!name.toLowerCase().endsWith('.mp3') || name.length <= 4) return null
  return join(folder, name)
}
