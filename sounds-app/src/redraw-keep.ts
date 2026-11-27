// What the Mod settings tab keeps when it draws its sections again (after a
// staged edit comes back): pure, so it is tested. The redraw replaces every
// control and pop-up; without this an open pop-up vanished, and text typed in a
// field not yet left (so not yet staged) was lost.

/** The control that had the focus before the redraw, as the tab read it. */
export type FocusedField = {
  mod: string
  option: string
  /** A text or number field holds typing that may not be staged yet; a switch or a list doesn't. */
  kind: 'text' | 'number' | 'other'
  /** What it holds now, and what it held when drawn (or last staged). */
  value: string
  drawn: string
  /** The caret (selection start and end); null where the field has none to read (number). */
  selection: readonly [number, number] | null
}

export type Before = {
  /** The mod whose preview pop-up is open, if any. */
  popup: string | null
  field: FocusedField | null
}

export type Keep = {
  /** The mod whose pop-up opens again. */
  reopen: string | null
  /** The control that gets the focus again: its typed value where it held unstaged typing, and its caret. */
  field: { mod: string; option: string; value: string | null; selection: readonly [number, number] | null } | null
}

export function keepAcrossRedraw(before: Before): Keep {
  // An open pop-up is modal: the page behind it holds no focus to give back.
  if (before.popup !== null) return { reopen: before.popup, field: null }
  const f = before.field
  if (f === null) return { reopen: null, field: null }
  const isTyped = f.kind !== 'other' && f.value !== f.drawn
  return { reopen: null, field: { mod: f.mod, option: f.option, value: isTyped ? f.value : null, selection: f.selection } }
}
