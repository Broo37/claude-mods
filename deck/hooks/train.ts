// The train's trip, pure, so the sounds app's preview runs it as the Deck
// does: the step of the tracks and the spur, a track's cells, and where the
// train's head stands on a leg.

// One step of the train, on every track and the spur, so it keeps one pace.
export const STEP_MS = 70

export type TrackCell = { ch: string; part: 'line' | 'label' | 'right' }

// A track as cells: a heavy rule, its label at the left, its figure at the right.
export const trackCells = (label: string, right: string, width: number, columns: number): TrackCell[] => {
  const tail = right === '' ? '' : ` ${right} `
  const room = Math.max(1, columns - 3 - 1 - (tail === '' ? 0 : tail.length + 2) - 2)
  const named = label.length > room ? `${label.slice(0, Math.max(0, room - 1))}…` : label
  const rule = Math.max(2, columns - 3 - named.length - 1 - (tail === '' ? 0 : tail.length + 2))
  const line = (text: string): TrackCell[] => [...text].map((ch): TrackCell => ({ ch, part: 'line' }))
  const gap: TrackCell = { ch: ' ', part: 'label' }
  const cells: TrackCell[] = [
    ...line('━━'),
    gap,
    ...[...named].map((ch): TrackCell => ({ ch, part: 'label' })),
    gap,
    ...line('━'.repeat(rule)),
    ...(tail === '' ? [] : [...[...tail].map((ch): TrackCell => ({ ch, part: 'right' })), ...line('━━')]),
  ]

  return cells.slice(0, Math.max(columns, width))
}

// Where the train's head stands on a leg `phase` steps into the trip: the leg
// is passed while it is from 0 up to the leg's lap.
export const headOf = (phase: number, start: number, cycle: number) => (phase % Math.max(1, cycle)) - start
