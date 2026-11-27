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
  const preview = PREVIEWS.get(mod)
  if (preview === undefined) return null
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

  // The chosen one is the one the line plays: an unset or unknown style is the mod's fallback.
  const now = style()
  const chosen = typeof now === 'string' && preview.styles.includes(now) ? now : preview.styles[0]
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
    // Space; detail 0) picks as before.
    tile.addEventListener('pointerdown', e => {
      if (e.button === 0 && !tile.disabled) pick(preview.options.style, name)
    })
    tile.addEventListener('click', e => {
      if (e.detail === 0) pick(preview.options.style, name)
    })
    loop.add(preview, tileCells, null, () => name, () => '')
    return tile
  })
  const node = el(
    'div',
    'preview',
    el('span', 'option-title', 'Preview'),
    el('span', 'option-desc', 'The line as it will read while Claude works, after Apply. Click an animation to choose it.'),
    line,
    el('div', 'gallery', ...tiles),
  )
  node.dataset.preview = mod
  return node
}
