import { expect, test } from 'bun:test'

import { editQueue, type Edit } from '../src/edit-queue'

// The Mod settings tab's edits: one at a time, in the order made, none dropped,
// each with the account it was made in.

type Pending = { edit: Edit; resolve: (v: string) => void; reject: (e: unknown) => void }

function fakeStage() {
  const calls: Pending[] = []
  const stage = (edit: Edit) => new Promise<string>((resolve, reject) => calls.push({ edit, resolve, reject }))
  return { calls, stage }
}

const tick = () => new Promise(r => setTimeout(r, 0))

test('a second edit made while the first is pending is staged too, after it, in its own account', async () => {
  const { calls, stage } = fakeStage()
  const drained: string[] = []
  const q = editQueue(stage, v => drained.push(v))
  let account: Edit['account'] = 'personal'

  // The wording leaves its field (blur) and the tile is clicked in the same moment.
  q.push({ account, mod: 'spinner', option: 'format', value: '{} hard…' })
  account = 'team'
  q.push({ account, mod: 'spinner', option: 'style', value: 'rainbow' })

  await tick()
  // One at a time: the second waits for the first.
  expect(calls.map(c => c.edit.option)).toEqual(['format'])
  expect(q.isBusy()).toBe(true)
  calls[0]!.resolve('view-1')
  await tick()
  expect(calls.map(c => c.edit)).toEqual([
    { account: 'personal', mod: 'spinner', option: 'format', value: '{} hard…' },
    { account: 'team', mod: 'spinner', option: 'style', value: 'rainbow' },
  ])
  // No redraw until the last one is done.
  expect(drained).toEqual([])
  calls[1]!.resolve('view-2')
  await q.idle()
  expect(drained).toEqual(['view-2'])
  expect(q.isBusy()).toBe(false)
})

test('a failed edit does not stop the ones after it; the redraw uses the last view that came back', async () => {
  const { calls, stage } = fakeStage()
  const drained: string[] = []
  const q = editQueue(stage, v => drained.push(v))
  q.push({ account: 'personal', mod: 'spinner', option: 'style', value: 'comet' })
  q.push({ account: 'personal', mod: 'spinner', option: 'format', value: 'x' })
  await tick()
  calls[0]!.resolve('view-1')
  await tick()
  calls[1]!.reject(new Error('EBUSY'))
  await q.idle()
  expect(calls.length).toBe(2)
  expect(drained).toEqual(['view-1'])
})

test('no redraw when every edit failed; a later edit starts a new round', async () => {
  const { calls, stage } = fakeStage()
  const drained: string[] = []
  const q = editQueue(stage, v => drained.push(v))
  q.push({ account: 'personal', mod: 'spinner', option: 'style', value: 'comet' })
  await tick()
  calls[0]!.reject(new Error('EBUSY'))
  await q.idle()
  expect(drained).toEqual([])
  q.push({ account: 'team', mod: 'deck', option: 'panels', value: 'a' })
  await tick()
  calls[1]!.resolve('view-2')
  await q.idle()
  expect(drained).toEqual(['view-2'])
})
