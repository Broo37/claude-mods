import { expect, test } from 'bun:test'

import { loadMods, startTabs } from '../src/startup'

// The window's start: the Sounds tab comes from its own request, and a Mod
// settings tab that can't load (staging.json locked) only shows its error.

const locked = () => Promise.reject(new Error("Error invoking remote method 'mods:view': Error: can't read staging.json right now"))

test('a Mods load failure does not keep the Sounds tab from drawing', async () => {
  const drawn: string[] = []
  const failed: string[] = []
  const started = await startTabs({
    sounds: async () => 'sounds view',
    takeSounds: v => drawn.push(v),
    mods: () => loadMods(locked, () => drawn.push('mods'), m => m !== null && failed.push(m)),
  })
  expect(drawn).toEqual(['sounds view'])
  expect(failed).toEqual(["The mod settings can't be loaded right now (can't read staging.json right now). Trying again when the window gets focus."])
  expect(started).toEqual({ isModsLoaded: false })
})

test('Sounds draws without waiting for a Mods load that hangs', async () => {
  const drawn: string[] = []
  void startTabs({ sounds: async () => 'sounds view', takeSounds: v => drawn.push(v), mods: () => new Promise<boolean>(() => undefined) })
  await new Promise(r => setTimeout(r, 10))
  expect(drawn).toEqual(['sounds view'])
})

test('a load that works after a failure clears the error', async () => {
  const errors: (string | null)[] = []
  let taken = 0
  expect(await loadMods(locked, () => taken++, m => errors.push(m))).toBe(false)
  expect(await loadMods(async () => 'view', () => taken++, m => errors.push(m))).toBe(true)
  expect(taken).toBe(1)
  expect(errors[1]).toBeNull()
})
