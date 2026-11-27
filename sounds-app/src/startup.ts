// How the window starts its two tabs. The Sounds tab draws from its own
// request; the Mod settings tab loads beside it, and when it can't (staging.json
// locked, a settings file busy) only that tab shows why, and tries again when
// the window gets focus. Neither waits for the other.

/** Why the IPC call failed, without Electron's "Error invoking remote method" wrapping. */
const reasonOf = (error: unknown): string => {
  const text = error instanceof Error ? error.message : String(error)
  return text.replace(/^Error invoking remote method '[^']*': /, '').replace(/^Error: /, '')
}

/** Loads the Mod settings tab; shows the error (or null once it works). Never throws. */
export async function loadMods<V>(load: () => Promise<V>, take: (v: V) => void, showError: (message: string | null) => void): Promise<boolean> {
  try {
    take(await load())
    showError(null)
    return true
  } catch (error) {
    showError(`The mod settings can't be loaded right now (${reasonOf(error)}). Trying again when the window gets focus.`)
    return false
  }
}

export async function startTabs<S>(o: { sounds: () => Promise<S>; takeSounds: (v: S) => void; mods: () => Promise<boolean> }): Promise<{ isModsLoaded: boolean }> {
  const sounds = o.sounds().then(o.takeSounds)
  const isModsLoaded = await o.mods().catch(() => false)
  await sounds
  return { isModsLoaded }
}
