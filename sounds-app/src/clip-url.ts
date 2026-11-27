import { lstat, realpath } from 'node:fs/promises'
import { basename, isAbsolute, join, relative } from 'node:path'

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

// The file a clip:// request may be served from: a plain file (lstat, so no
// symlink or junction, even one pointing back inside), whose real path sits
// directly in the clips folder's real path. That real path is what is served.
export async function checkedClip(folder: string, name: string): Promise<string | null> {
  const path = resolveClip(folder, name)
  if (path === null) return null
  try {
    const info = await lstat(path)
    if (info.isSymbolicLink() || !info.isFile()) return null
    const [real, realFolder] = await Promise.all([realpath(path), realpath(folder)])
    const rel = relative(realFolder, real)
    if (rel === '' || isAbsolute(rel) || rel !== basename(real)) return null
    return real
  } catch {
    return null
  }
}
