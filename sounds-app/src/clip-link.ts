// The clip:// url of a clip, and back. No Node here: the preload and the
// renderer use it too.

export const CLIP_SCHEME = 'clip'

export const clipUrlOf = (name: string) => `${CLIP_SCHEME}://clip/${encodeURIComponent(name)}`

/** The clip name a clip:// url asks for; null when the url can't be read. */
export function clipNameOf(url: string): string | null {
  try {
    const path = new URL(url).pathname
    return decodeURIComponent(path.startsWith('/') ? path.slice(1) : path)
  } catch {
    return null
  }
}
