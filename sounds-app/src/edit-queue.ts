import type { AccountId } from './api'

// The Mod settings tab's edits, staged one at a time in the order they were
// made. An edit carries the account and mod as they were when it was made, so
// an account switch while it waits can't move it. The tab redraws once, from
// the last view that came back, when nothing is left waiting: a redraw in
// between would replace controls (or a gallery tile) the user is still using.

export type Edit = { account: AccountId; mod: string; option: string; value: unknown }

export function editQueue<V>(stage: (edit: Edit) => Promise<V>, onDrained: (last: V) => void) {
  const waiting: Edit[] = []
  let running: Promise<void> | null = null

  async function drain() {
    let last: { view: V } | null = null
    while (waiting.length > 0) {
      const edit = waiting.shift()!
      try {
        last = { view: await stage(edit) }
      } catch {
        // A failed edit leaves the tab as it was; the next one still runs.
      }
    }
    running = null
    if (last !== null) onDrained(last.view)
  }

  return {
    push(edit: Edit) {
      waiting.push({ ...edit })
      running ??= drain()
    },
    isBusy: () => running !== null,
    /** Resolves when every edit made so far is done. */
    idle: async () => {
      while (running !== null) await running
    },
  }
}
