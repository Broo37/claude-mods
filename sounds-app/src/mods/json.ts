// Small JSON helpers shared by staging and apply.

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Deep equality of two JSON values; key order does not count. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((x, i) => same(x, b[i]))
  }
  if (!isObject(a) || !isObject(b)) return false
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  return ka.every(k => Object.hasOwn(b, k) && same(a[k], b[k]))
}

/** JSON.parse that ignores a leading byte order mark. */
export const parseJson = (text: string): unknown => JSON.parse(text.replace(/^\uFEFF/, ''))

/**
 * The first key that appears twice in one object of a JSON text, or null.
 * JSON.parse keeps the last one silently; writing back would drop the other.
 * Keys compare as decoded strings, so "a" and "\u0061" are the same key.
 * Expects text JSON.parse accepted.
 */
export function duplicateKey(text: string): string | null {
  const stack: (Set<string> | null)[] = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '{') stack.push(new Set())
    else if (c === '[') stack.push(null)
    else if (c === '}' || c === ']') stack.pop()
    else if (c === '"') {
      let j = i + 1
      while (text[j] !== '"') j += text[j] === '\\' ? 2 : 1
      const raw = text.slice(i, j + 1)
      i = j
      const keys = stack[stack.length - 1]
      if (keys === null || keys === undefined) continue
      let k = j + 1
      while (/\s/.test(text[k] ?? '')) k++
      if (text[k] !== ':') continue
      const key = JSON.parse(raw) as string
      if (keys.has(key)) return key
      keys.add(key)
    }
  }
  return null
}

/** Whether a JSON text holds a -0 (JSON.stringify writes it back as 0). */
export const hasNegativeZero = (text: string): boolean =>
  [...text.matchAll(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)].some(([t]) => !t.startsWith('"') && Object.is(Number(t), -0))
