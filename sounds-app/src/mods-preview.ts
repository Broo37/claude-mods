import { PREVIEWS } from './mods/previews'
import type { Cell, spinnerPreview } from './mods/previews/spinner'

// Live previews under a mod's options in the Mod settings tab (only spinner
// has one): a terminal-like line playing the value as it would be after
// Apply, and a gallery of every style, each playing. One requestAnimationFrame
// loop plays every preview on screen; it stops while the window is hidden or
// the tab isn't shown, and wake() starts it again. Nothing here stages or
// writes; a gallery pick goes through the tab's own stage path.

type Player = {
  preview: typeof spinnerPreview
  cells: HTMLElement
  text: HTMLElement | null
  style: () => unknown
  format: () => unknown
  // What is drawn now, so a frame that didn't move isn't drawn again.
  drawn: string
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]) {
  const node = document.createElement(tag)
  node.className = cls
  node.append(...kids)
  return node
}

function paint(target: HTMLElement, cells: Cell[]) {
  // Reuse the spans; a frame of another width builds them again.
  if (target.childElementCount !== cells.length) target.replaceChildren(...cells.map(() => el('span', 'cell')))
  cells.forEach(([char, color], i) => {
    const span = target.children[i] as HTMLElement
    if (span.textContent !== char) span.textContent = char
    // Set through the CSSOM, which the page's CSP (style-src 'self') allows.
    span.style.color = color
  })
}

export function previewLoop(isShown: () => boolean) {
  const players: Player[] = []
  const start = performance.now()
  let isRunning = false

  function drawAll(now: number) {
    const elapsed = now - start
    for (const p of players) {
      const { preview } = p
      const style = p.style()
      const format = p.format()
      const frame = Math.floor(elapsed / preview.frameMs(style))
      const key = `${String(style)}\u0000${String(format)}\u0000${frame}`
      if (key === p.drawn) continue
      p.drawn = key
      const { cells, text } = preview.at(style, format, elapsed)
      paint(p.cells, cells)
      if (p.text !== null && p.text.textContent !== ` ${text}`) p.text.textContent = ` ${text}`
    }
  }

  function tick(now: number) {
    if (players.length === 0 || !isShown()) {
      isRunning = false
      return
    }
    drawAll(now)
    requestAnimationFrame(tick)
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
    add(preview: typeof spinnerPreview, cells: HTMLElement, text: HTMLElement | null, style: () => unknown, format: () => unknown) {
      const p: Player = { preview, cells, text, style, format, drawn: '' }
      players.push(p)
      // Drawn at once, so a preview never shows empty, even while paused.
      drawAll(performance.now())
      wake()
    },
    /** Forget the preview drawn into `cells` (a gallery that closed). */
    remove(cells: HTMLElement) {
      const at = players.findIndex(p => p.cells === cells)
      if (at >= 0) players.splice(at, 1)
    },
    isRunning: () => isRunning,
    count: () => players.length,
  }
}

export type PreviewLoop = ReturnType<typeof previewLoop>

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
  // A const the pop-up's handlers can see as defined.
  const preview = found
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
  const gallery = el('div', 'gallery')
  const close = el('button', '', 'Close')
  close.type = 'button'
  const title = el('h1', '', 'Animations')
  title.id = `looks-title-${mod}`
  const dialog = el(
    'div',
    'review looks',
    title,
    el('p', 'review-note', isOff ? 'This mod is not on in this account, so nothing can be chosen here.' : 'Click one to choose it; Apply saves it.'),
    gallery,
    el('div', 'review-actions', close),
  )
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  dialog.setAttribute('aria-labelledby', title.id)
  const panel = el('div', 'overlay', dialog)
  panel.hidden = true
  const opener = el('button', 'see-looks', 'See all animations…')
  opener.type = 'button'

  function closeLooks() {
    if (panel.hidden) return
    for (const cells of gallery.querySelectorAll<HTMLElement>('.cells')) loop.remove(cells)
    gallery.replaceChildren()
    panel.hidden = true
    opener.focus()
  }

  function openLooks() {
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
        closeLooks()
      })
      tile.addEventListener('click', e => {
        if (e.detail !== 0) return
        pick(preview.options.style, name)
        closeLooks()
      })
      return tile
    })
    gallery.replaceChildren(...tiles)
    panel.hidden = false
    tiles.forEach(tile => loop.add(preview, tile.querySelector<HTMLElement>('.cells')!, null, () => tile.dataset.look, () => ''))
    ;(tiles.find(t => t.dataset.look === chosen) ?? close).focus()
  }

  opener.addEventListener('click', openLooks)
  close.addEventListener('click', closeLooks)
  panel.addEventListener('pointerdown', e => {
    if (e.target === panel) closeLooks()
  })
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      closeLooks()
    }
  })

  const head = el('div', 'preview-head', el('span', 'option-title', 'Preview'), opener)
  const node = el(
    'div',
    'preview',
    head,
    el('span', 'option-desc', 'The line as it will read while Claude works, after Apply.'),
    line,
    panel,
  )
  node.dataset.preview = mod
  return node
}
