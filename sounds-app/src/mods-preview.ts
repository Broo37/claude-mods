import { PREVIEWS } from './mods/previews'
import type { Rows, RowsPreview, Values } from './mods/previews/cells'
import type { Cell as SpinnerCell, spinnerPreview } from './mods/previews/spinner'

// Live previews under a mod's options in the Mod settings tab: a terminal-like
// strip playing the values as they would be after Apply and, behind a button,
// a pop-up with more (spinner's gallery of every style; for the others the
// full picture). One requestAnimationFrame loop plays every preview on
// screen; it stops while the window is hidden or the tab isn't shown, and
// wake() starts it again. A pop-up's pictures join the loop when it opens and
// leave it when it closes. Nothing here stages or writes; a gallery pick goes
// through the tab's own stage path.

type Player = {
  target: HTMLElement
  // What the picture shows now, as a key: a picture whose key didn't move isn't drawn again.
  key: (elapsed: number, now: number) => string
  draw: (elapsed: number, now: number) => void
  drawn: string
  hasFailed: boolean
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]) {
  const node = document.createElement(tag)
  node.className = cls
  node.append(...kids)
  return node
}

function paint(target: HTMLElement, cells: SpinnerCell[]) {
  // Reuse the spans; a frame of another width builds them again.
  if (target.childElementCount !== cells.length) target.replaceChildren(...cells.map(() => el('span', 'cell')))
  cells.forEach(([char, color], i) => {
    const span = target.children[i] as HTMLElement
    if (span.textContent !== char) span.textContent = char
    // Set through the CSSOM, which the page's CSP (style-src 'self') allows.
    span.style.color = color
  })
}

/** Rows of cells into `target`, a div a row, reusing what is there. */
function paintRows(target: HTMLElement, rows: Rows) {
  if (target.childElementCount !== rows.length) target.replaceChildren(...rows.map(() => el('div', 'term-row')))
  rows.forEach((cells, r) => {
    const row = target.children[r] as HTMLElement
    if (row.childElementCount !== cells.length) row.replaceChildren(...cells.map(() => el('span', 'cell')))
    cells.forEach(([char, color, look], i) => {
      const span = row.children[i] as HTMLElement
      if (span.textContent !== char) span.textContent = char
      span.style.color = color
      span.style.backgroundColor = look?.background ?? ''
      span.style.fontWeight = look?.bold === true ? '700' : ''
      span.style.opacity = look?.dim === true ? '0.6' : ''
      span.style.textDecoration = look?.underline === true ? 'underline' : ''
    })
  })
}

export function previewLoop(isShown: () => boolean) {
  const players: Player[] = []
  const start = performance.now()
  let isRunning = false

  function drawAll(now: number) {
    const elapsed = now - start
    const clock = Date.now()
    // A picture that throws is skipped (said once), never the others or the
    // loop: it is tried again when its key moves.
    for (const p of [...players]) {
      try {
        const key = p.key(elapsed, clock)
        if (key === p.drawn) continue
        p.drawn = key
        p.draw(elapsed, clock)
      } catch (error) {
        if (!p.hasFailed) console.error('A mod preview failed to draw:', error)
        p.hasFailed = true
      }
    }
  }

  function tick(now: number) {
    if (players.length === 0 || !isShown()) {
      isRunning = false
      return
    }
    try {
      drawAll(now)
    } finally {
      requestAnimationFrame(tick)
    }
  }

  function wake() {
    if (isRunning || players.length === 0 || !isShown()) return
    isRunning = true
    requestAnimationFrame(tick)
  }

  document.addEventListener('visibilitychange', wake)

  return {
    wake,
    /** Forget every preview; the tab calls this before drawing its sections again. */
    clear() {
      players.length = 0
    },
    /** Plays a picture drawn into `target`: `key` says when it moved, `draw` draws it. */
    play(target: HTMLElement, key: Player['key'], draw: Player['draw']) {
      players.push({ target, key, draw, drawn: '', hasFailed: false })
      // Drawn at once, so a preview never shows empty, even while paused.
      drawAll(performance.now())
      wake()
    },
    /** A spinner line: its cells and the wording beside them. */
    add(preview: typeof spinnerPreview, cells: HTMLElement, text: HTMLElement | null, style: () => unknown, format: () => unknown) {
      this.play(
        cells,
        elapsed => {
          const s = style()
          return `${String(s)}\u0000${String(format())}\u0000${Math.floor(elapsed / preview.frameMs(s))}`
        },
        elapsed => {
          const { cells: drawn, text: said } = preview.at(style(), format(), elapsed)
          paint(cells, drawn)
          if (text !== null && text.textContent !== ` ${said}`) text.textContent = ` ${said}`
        },
      )
    },
    /** Forget the preview drawn into `target` (a pop-up that closed). */
    remove(target: HTMLElement) {
      const at = players.findIndex(p => p.target === target)
      if (at >= 0) players.splice(at, 1)
    },
    isRunning: () => isRunning,
    count: () => players.length,
  }
}

export type PreviewLoop = ReturnType<typeof previewLoop>

/**
 * A pop-up over the tab (the review panel's look): a native modal <dialog>, so
 * the focus stays in it and the page behind is inert while it is open. Built by
 * `fill` when it opens (which may name the control to focus; Close otherwise)
 * and emptied by `empty` when it closes. Opening an open one does nothing, so
 * its pictures join the loop once. Esc, Close or a press outside it closes it,
 * and the button that opened it gets the focus back.
 */
function popup(
  mod: string,
  opener: HTMLButtonElement,
  title: string,
  note: string,
  cls: string,
  fill: (body: HTMLElement) => HTMLElement | null,
  empty: (body: HTMLElement) => void,
) {
  const body = el('div', 'popup-body')
  const close = el('button', '', 'Close')
  close.type = 'button'
  const heading = el('h1', '', title)
  heading.id = `${cls}-title-${mod}`
  const dialog = el('dialog', `review popup ${cls}`, heading, el('p', 'review-note', note), body, el('div', 'review-actions', close))
  dialog.setAttribute('aria-labelledby', heading.id)
  let isFilled = false

  function clear() {
    if (!isFilled) return
    isFilled = false
    empty(body)
    body.replaceChildren()
  }

  function hide() {
    if (!dialog.open) return
    clear()
    dialog.close()
    if (opener.isConnected) opener.focus()
  }

  function show() {
    if (dialog.open || !dialog.isConnected) return
    dialog.showModal()
    isFilled = true
    const first = fill(body)
    // Without scrolling: a tall picture opens at its top, not at the button below it.
    ;(first !== null && !(first instanceof HTMLButtonElement && first.disabled) ? first : close).focus({ preventScroll: true })
  }

  // Opened on the press, as the gallery's tiles pick: the press can blur a
  // field whose edit stages and redraws the tab before the button comes up, and
  // a click on a button the redraw replaced never fires. A click from the
  // keyboard (Enter, Space; detail 0) opens as before.
  opener.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    // The press would focus the opener, behind the dialog it just opened.
    e.preventDefault()
    show()
  })
  opener.addEventListener('click', e => {
    if (e.detail === 0) show()
  })
  close.addEventListener('click', hide)
  // A press on the backdrop lands on the dialog itself, outside its box.
  dialog.addEventListener('pointerdown', e => {
    if (e.target !== dialog) return
    const box = dialog.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) hide()
  })
  // Esc: closed our way (the opener gets the focus back).
  dialog.addEventListener('cancel', e => {
    e.preventDefault()
    hide()
  })
  // Closed any other way: its pictures still leave the loop.
  dialog.addEventListener('close', () => {
    if (!dialog.open) clear()
  })
  return { panel: dialog, show, hide, isOpen: () => dialog.open }
}

// Each preview block's pop-up, to open it again after the tab draws anew.
const popups = new WeakMap<HTMLElement, { show: () => void; isOpen: () => boolean }>()

/** The mod whose preview pop-up is open under `root`, if any. */
export function openPopupIn(root: HTMLElement): string | null {
  for (const block of root.querySelectorAll<HTMLElement>('[data-preview]')) if (popups.get(block)?.isOpen() === true) return block.dataset.preview ?? null
  return null
}

/** Opens the preview pop-up of `mod` under `root` (one drawn anew). */
export function reopenPopup(root: HTMLElement, mod: string) {
  const block = root.querySelector<HTMLElement>(`[data-preview="${CSS.escape(mod)}"]`)
  if (block !== null) popups.get(block)?.show()
}

/**
 * The preview block for a mod, or null for a mod without one. `read` gives an
 * option's value as the tab shows it now (its control, so typing shows before
 * anything is staged); `pick` stages a value of an option.
 */
export function previewBlock(
  loop: PreviewLoop,
  mod: string,
  read: (option: string) => unknown,
  pick: (option: string, value: string) => void,
  isOff: boolean,
): HTMLElement | null {
  const found = PREVIEWS.get(mod)
  if (found === undefined) return null
  const { node, pop } = found.kind === 'rows' ? rowsBlock(loop, found, read) : spinnerBlock(loop, found, read, pick, isOff)
  node.dataset.preview = mod
  if (pop !== null) popups.set(node, pop)
  return node
}

function rowsBlock(loop: PreviewLoop, preview: RowsPreview, read: (option: string) => unknown) {
  const values = (): Values => Object.fromEntries(preview.options.map(option => [option, read(option)]))
  // The picture's key: the values it reads and its frame; a still one moves with the minute (a clock in it).
  const keyOf = (elapsed: number, now: number) => {
    const v = values()
    const ms = preview.frameMs(v)
    return `${JSON.stringify(v)}\u0000${ms === null ? Math.floor(now / 60_000) : Math.floor(elapsed / ms)}`
  }
  // The cells change often inside an aria-live list: hidden from assistive tech,
  // which reads the note and the label instead.
  const strip = el('div', 'term-rows')
  strip.setAttribute('aria-hidden', 'true')
  const line = el('div', 'term-line', strip)
  line.setAttribute('aria-label', 'How it will look after Apply')
  const note = el('span', 'option-desc preview-note')
  loop.play(strip, keyOf, (elapsed, now) => {
    const v = values()
    paintRows(strip, preview.inline(v, elapsed, now))
    const said = preview.note(v, now) ?? ''
    if (note.textContent !== said) note.textContent = said
    note.hidden = said === ''
  })

  const head = el('div', 'preview-head', el('span', 'option-title', 'Preview'))
  const kids: (Node | string)[] = [head, el('span', 'option-desc', preview.describe), line, note]
  const { bigger } = preview
  let pop: ReturnType<typeof popup> | null = null
  if (bigger !== undefined) {
    const opener = el('button', 'see-more see-bigger', 'See it bigger…')
    opener.type = 'button'
    head.append(opener)
    pop = popup(
      preview.mod,
      opener,
      bigger.title,
      'As it will look after Apply, with sample data.',
      'bigger',
      body => {
        const rows = el('div', 'term-rows')
        rows.setAttribute('aria-hidden', 'true')
        body.append(el('div', 'term-line big', rows))
        loop.play(rows, keyOf, (elapsed, now) => paintRows(rows, bigger.at(values(), elapsed, now)))
        return null
      },
      body => {
        for (const rows of body.querySelectorAll<HTMLElement>('.term-rows')) loop.remove(rows)
      },
    )
    kids.push(pop.panel)
  }
  return { node: el('div', 'preview', ...kids), pop }
}

function spinnerBlock(
  loop: PreviewLoop,
  preview: typeof spinnerPreview,
  read: (option: string) => unknown,
  pick: (option: string, value: string) => void,
  isOff: boolean,
) {
  const mod = preview.mod
  const style = () => read(preview.options.style)
  const format = () => read(preview.options.format)
  // The cells change many times a second inside an aria-live list: hidden from
  // assistive tech, which reads the wording beside them and the tiles' labels.
  const cells = el('span', 'cells')
  cells.setAttribute('aria-hidden', 'true')
  const text = el('span', 'said')
  text.style.color = preview.textColor
  const line = el('div', 'term-line', cells, text)
  line.setAttribute('aria-label', 'How the line will look after Apply')
  loop.add(preview, cells, text, style, format)

  // The gallery of every animation lives in a pop-up, built when it opens and
  // dropped from the loop when it closes: closed, only the line above plays.
  const now = style()
  const chosen = typeof now === 'string' && preview.styles.includes(now) ? now : preview.styles[0]
  const opener = el('button', 'see-more see-looks', 'See all animations…')
  opener.type = 'button'
  const pop = popup(
    mod,
    opener,
    'Animations',
    isOff ? 'This mod is not on in this account, so nothing can be chosen here.' : 'Click one to choose it; Apply saves it.',
    'looks',
    body => {
      const gallery = el('div', 'gallery')
      body.append(gallery)
      const tiles = preview.styles.map(name => {
        const tileCells = el('span', 'cells')
        tileCells.setAttribute('aria-hidden', 'true')
        const isChosen = name === chosen
        const tile = el('button', `look${isChosen ? ' chosen' : ''}`, tileCells, el('span', 'look-name', name))
        tile.type = 'button'
        tile.disabled = isOff
        tile.dataset.look = name
        tile.setAttribute('aria-pressed', String(isChosen))
        tile.setAttribute('aria-label', `Animation: ${name}`)
        // Picked on the press, not the click: the press can blur a field whose edit
        // stages and redraws the tab before the button comes up, and a click on a
        // tile the redraw replaced never fires. A click from the keyboard (Enter,
        // Space; detail 0) picks as before. Either way the pop-up closes; the
        // redraw after staging shows the line playing the new choice.
        tile.addEventListener('pointerdown', e => {
          if (e.button !== 0 || tile.disabled) return
          pick(preview.options.style, name)
          pop.hide()
        })
        tile.addEventListener('click', e => {
          if (e.detail !== 0) return
          pick(preview.options.style, name)
          pop.hide()
        })
        return tile
      })
      gallery.replaceChildren(...tiles)
      tiles.forEach(tile => loop.add(preview, tile.querySelector<HTMLElement>('.cells')!, null, () => tile.dataset.look, () => ''))
      return tiles.find(t => t.dataset.look === chosen) ?? null
    },
    body => {
      for (const cells of body.querySelectorAll<HTMLElement>('.cells')) loop.remove(cells)
    },
  )

  const head = el('div', 'preview-head', el('span', 'option-title', 'Preview'), opener)
  return { node: el('div', 'preview', head, el('span', 'option-desc', 'The line as it will read while Claude works, after Apply.'), line, pop.panel), pop }
}
