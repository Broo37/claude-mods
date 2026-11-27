import { EVENTS } from '../../sounds/hooks/events'
import type { SoundEvent } from '../../sounds/hooks/events'
import { isMutedNow } from '../../sounds/hooks/settings-file'
import type { Change, ModsApi, SoundsApi, View } from './api'
import { EXPLAIN } from './explain'
import { modsTab } from './mods-tab'
import { startTabs } from './startup'

// The window, two tabs. Sounds: moments on the left, the chosen one on the
// right, the master switch and mute on top. Mod settings: see mods-tab.ts.
// In the Sounds tab: Every change goes to main, which re-reads the file,
// applies it and hands back the new view. Nothing plays except on a Play click.

const api = (window as unknown as { sounds: SoundsApi }).sounds
const modsApi = (window as unknown as { mods: ModsApi }).mods

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const master = $<HTMLInputElement>('master')
const status = $('status')
const unmute = $<HTMLButtonElement>('unmute')
const bad = $('bad')
const unreadable = $('unreadable')
const muteFile = $('mutefile')
const removeMute = $<HTMLButtonElement>('remove-mutefile')
const moments = $('moments')
const detail = $('detail')

const CALM = EVENTS.filter(e => !e.busy)
const BUSY = EVENTS.filter(e => e.busy)
const MARK = '◄ plays here'

let view: View | null = null
const asked = new URLSearchParams(location.search).get('select')
let selected = EVENTS.some(e => e.key === asked) ? asked! : EVENTS[0]!.key

// One clip at a time; Play on the clip that is playing stops it.
const audio = new Audio()
let playing: string | null = null

function stop() {
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
  playing = null
  draw()
}

function play(clip: string) {
  if (playing === clip) return stop()
  audio.pause()
  audio.src = api.clipUrl(clip)
  playing = clip
  audio.play().catch(() => {
    if (playing === clip) playing = null
    draw()
  })
  draw()
}

audio.addEventListener('ended', () => {
  playing = null
  draw()
})
audio.addEventListener('error', () => {
  if (playing !== null) {
    playing = null
    draw()
  }
})

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (Node | string)[]) {
  const node = document.createElement(tag)
  const { class: cls, ...rest } = props
  if (cls) node.className = cls
  Object.assign(node, rest)
  node.append(...kids)
  return node
}

const hhmm = (ms: number) => {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// No edit while the file is bad, or can't be read right now.
const isLocked = () => view === null || view.isBad || view.isUnreadable

async function send(c: Change) {
  if (isLocked()) return
  take(await api.change(c))
}

function take(v: View) {
  // A file that can't be read just now shows the settings last seen, locked,
  // not the defaults main falls back to; main keeps polling until it reads.
  view = v.isUnreadable && view !== null ? { ...view, isBad: false, isUnreadable: true } : v
  // A bad file plays nothing from the window either.
  if (v.isBad && playing !== null) {
    audio.pause()
    playing = null
  }
  // A clip that left the folder stops.
  if (playing !== null && !v.clips.includes(playing)) {
    audio.pause()
    playing = null
  }
  draw()
}

const settingOf = (key: string) => view?.sounds.events[key] ?? { on: false, clip: '' }
const isMissing = (clip: string) => clip !== '' && view !== null && !view.clips.includes(clip)

function switchFor(e: SoundEvent, extra = '') {
  const input = el('input', { type: 'checkbox', checked: settingOf(e.key).on, disabled: isLocked() })
  input.setAttribute('aria-label', `${e.label}: on or off`)
  input.addEventListener('click', ev => ev.stopPropagation())
  input.addEventListener('change', () => void send({ kind: 'event', key: e.key, on: input.checked }))
  return el('label', { class: `switch ${extra}` }, input, el('span', { class: 'track' }, el('span', { class: 'knob' })))
}

function row(e: SoundEvent) {
  const one = settingOf(e.key)
  const clip =
    one.clip === ''
      ? el('span', { class: 'clip none' }, 'no clip')
      : el('span', { class: `clip${isMissing(one.clip) ? ' missing' : ''}` }, one.clip.replace(/\.mp3$/i, ''), isMissing(one.clip) ? el('span', { class: 'tag' }, 'missing') : '')
  const node = el(
    'div',
    { class: `row${e.key === selected ? ' selected' : ''}${one.on ? ' on' : ''}`, tabIndex: 0 },
    switchFor(e),
    el('span', { class: 'row-text' }, el('span', { class: 'label' }, e.label), clip),
  )
  node.setAttribute('role', 'button')
  node.setAttribute('aria-pressed', String(e.key === selected))
  node.dataset.key = e.key
  node.addEventListener('click', () => select(e.key))
  node.addEventListener('keydown', ev => {
    // Space on the switch toggles it; only keys on the row itself move.
    if (ev.target !== node) return
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault()
      select(e.key)
    } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault()
      const i = EVENTS.findIndex(x => x.key === e.key) + (ev.key === 'ArrowDown' ? 1 : -1)
      const next = EVENTS[Math.max(0, Math.min(EVENTS.length - 1, i))]!
      select(next.key)
      moments.querySelector<HTMLElement>(`[data-key="${next.key}"]`)?.focus()
    }
  })
  return node
}

// Selecting never plays: it only shows.
function select(key: string) {
  selected = key
  draw()
  detail.scrollTop = 0
}

function drawMoments() {
  const top = moments.scrollTop
  // Keyboard focus survives the redraw: the same row, or the same switch.
  const focused = document.activeElement
  const focusKey = focused instanceof HTMLElement && moments.contains(focused) ? focused.closest<HTMLElement>('.row')?.dataset.key : undefined
  const wasSwitch = focused instanceof HTMLInputElement
  moments.replaceChildren(
    ...CALM.map(row),
    el('h2', { class: 'group' }, 'Busy: fires on every tool call'),
    el('p', { class: 'group-note' }, 'These play many times a turn. Leave them off unless you really want that.'),
    ...BUSY.map(row),
  )
  moments.scrollTop = top
  if (focusKey !== undefined) {
    const again = moments.querySelector<HTMLElement>(`[data-key="${focusKey}"]`)
    ;(wasSwitch ? again?.querySelector<HTMLElement>('input') : again)?.focus({ preventScroll: true })
  }
}

function playButton(clip: string, isDisabled = false) {
  const isPlaying = playing === clip
  const b = el('button', { class: `play${isPlaying ? ' playing' : ''}`, disabled: isDisabled || isLocked() }, isPlaying ? '■ Stop' : '▶ Play')
  b.setAttribute('aria-label', `${isPlaying ? 'Stop' : 'Play'} ${clip}`)
  b.addEventListener('click', () => play(clip))
  return b
}

function picture(lines: string[]) {
  return el(
    'pre',
    { class: 'terminal' },
    ...lines.map(line => {
      const at = line.indexOf(MARK)
      if (at < 0) return el('div', { class: 'line' }, line === '' ? ' ' : line)
      return el('div', { class: 'line here' }, line.slice(0, at), el('span', { class: 'marker' }, MARK))
    }),
  )
}

function clipGrid(current: string) {
  if (view === null) return el('div')
  const folder = view.sounds.folder
  const change = el('button', { disabled: isLocked() }, 'Change…')
  change.addEventListener('click', async () => take(await api.pickFolder()))
  const head = el('div', { class: 'folder' }, el('span', { class: 'folder-label' }, 'Clips folder'), el('code', { class: 'path', title: folder }, folder), change)

  if (view.isFolderMissing) return el('div', {}, head, el('p', { class: 'empty' }, `This folder can't be found. Pick the folder that holds your .mp3 clips with Change…`))
  if (view.clips.length === 0) return el('div', {}, head, el('p', { class: 'empty' }, 'No .mp3 files in this folder. Put some clips there, or pick another folder with Change…'))

  const cards = view.clips.map(clip => {
    const isCurrent = clip === current
    const use = el('button', { class: 'use', disabled: isCurrent || isLocked() }, isCurrent ? 'In use' : 'Use')
    use.addEventListener('click', () => void send({ kind: 'event', key: selected, on: true, clip }))
    return el(
      'div',
      { class: `card${isCurrent ? ' current' : ''}${playing === clip ? ' is-playing' : ''}` },
      el('span', { class: 'card-name', title: clip }, clip.replace(/\.mp3$/i, '')),
      el('span', { class: 'card-actions' }, playButton(clip), use),
    )
  })
  return el('div', {}, head, el('div', { class: 'grid' }, ...cards))
}

function drawDetail() {
  const e = EVENTS.find(x => x.key === selected)!
  const one = settingOf(e.key)
  const explain = EXPLAIN[e.key]
  const top = detail.scrollTop
  const missing = isMissing(one.clip)

  const current =
    one.clip === ''
      ? el('div', { class: 'current-clip' }, el('span', { class: 'none' }, 'No clip yet: pick one below with Use.'))
      : el(
          'div',
          { class: 'current-clip' },
          el('span', { class: 'clip-name' }, one.clip),
          missing ? el('span', { class: 'tag' }, 'missing from the folder') : '',
          playButton(one.clip, missing),
        )

  const onText = !one.on ? 'Off' : one.clip === '' ? 'On, but no clip yet' : 'On'

  detail.replaceChildren(
    el(
      'div',
      { class: 'detail-head' },
      el('div', {}, el('h1', {}, e.label), el('div', { class: 'key' }, `${e.key} · ${e.hook}${e.busy ? ' · busy' : ''}`)),
      el('div', { class: 'detail-switch' }, switchFor(e, 'big'), el('span', { class: 'on-text' }, onText)),
    ),
    el('p', { class: 'when' }, explain?.when ?? ''),
    picture(explain?.picture ?? []),
    el('h2', {}, 'Its clip'),
    current,
    el('h2', {}, 'Every clip'),
    clipGrid(one.clip),
  )
  detail.scrollTop = top
}

function drawTop() {
  if (view === null) return
  const s = view.sounds
  const now = Date.now()
  master.checked = s.enabled
  master.disabled = isLocked()
  const muted = isMutedNow(s, now)
  status.textContent = view.isUnreadable
    ? "Can't read sounds.json right now"
    : view.isBad
    ? "Can't read sounds.json"
    : !s.enabled
    ? 'Off until you unmute'
    : s.mutedUntil !== null && now < s.mutedUntil
      ? `Muted until ${hhmm(s.mutedUntil)}`
      : 'Sounds are on'
  status.className = `status${muted || isLocked() ? ' muted' : ''}`
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mute]')) b.disabled = isLocked()
  unmute.disabled = isLocked() || !muted
  removeMute.disabled = isLocked()
  bad.hidden = !view.isBad
  unreadable.hidden = !view.isUnreadable
  muteFile.hidden = !view.isMuteFile
  document.body.classList.toggle('is-bad', view.isBad)
  document.body.classList.toggle('is-unreadable', view.isUnreadable)
}

function draw() {
  if (view === null) return
  drawTop()
  drawMoments()
  drawDetail()
}

master.addEventListener('change', () => void send({ kind: 'enabled', value: master.checked }))
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mute]')) {
  b.addEventListener('click', () => void send({ kind: 'mute', duration: b.dataset.mute === '' ? null : b.dataset.mute! }))
}
unmute.addEventListener('click', () => void send({ kind: 'unmute' }))
$('reset').addEventListener('click', async () => take(await api.reset()))
removeMute.addEventListener('click', async () => take(await api.removeMuteFile()))

// Tabs. The Mod settings tab re-reads both settings files each time it is
// shown and when the window gets focus, so an outside edit shows.
type Tab = 'sounds' | 'mods'
const params = new URLSearchParams(location.search)
const startTab: Tab = params.get('tab') === 'mods' ? 'mods' : 'sounds'
const isCheck = params.get('check') === '1'
const tabCount = $('tab-count')
const mods = modsTab(modsApi, n => {
  tabCount.hidden = n === 0
  tabCount.textContent = String(n)
})
let tab: Tab = startTab

function showTab(t: Tab) {
  tab = t
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
    const isHere = b.dataset.tab === t
    b.classList.toggle('selected', isHere)
    b.setAttribute('aria-selected', String(isHere))
  }
  $('sounds-pane').hidden = t !== 'sounds'
  $('mods-pane').hidden = t !== 'mods'
  if (t === 'mods') mods.wake()
}

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
  b.addEventListener('click', () => {
    showTab(b.dataset.tab as Tab)
    if (b.dataset.tab === 'mods') void mods.refresh()
  })
}
// A Mod settings tab that failed to load tries again on focus, whichever tab shows.
window.addEventListener('focus', () => {
  if (tab === 'mods' || !mods.isLoaded()) void mods.refresh()
})
showTab(startTab)

api.onOutsideChange(take)
// "Muted until" runs out on its own: the top bar follows the clock.
setInterval(drawTop, 15_000)

// Sounds draws from its own request; a Mod settings tab that can't load
// shows its error there and never keeps the Sounds tab from drawing.
void startTabs({ sounds: () => api.view(), takeSounds: take, mods: () => mods.refresh() }).then(async () => {
  const rows = moments.querySelectorAll('.row').length
  // A check run opens the Mod settings tab too and counts its sections.
  if (isCheck) showTab('mods')
  const sections = mods.sections()
  showTab(startTab)
  // --review (checks only): the picture shows the review panel.
  // --focus <mod> (checks only): the picture shows that mod's section at the top.
  const focus = params.get('focus')
  if (isCheck && startTab === 'mods' && focus !== null) mods.focus(focus)
  // --looks (checks only): the picture shows that mod's animations pop-up.
  if (isCheck && startTab === 'mods' && params.get('looks') === '1') document.querySelector<HTMLButtonElement>('.see-looks')?.click()
  // --bigger (checks only): the picture shows the focused mod's preview pop-up.
  if (isCheck && startTab === 'mods' && params.get('bigger') === '1' && focus !== null) {
    document.querySelector<HTMLButtonElement>(`section.mod[data-mod="${CSS.escape(focus)}"] .see-more`)?.click()
  }
  if (isCheck && startTab === 'mods' && params.get('review') === '1') await mods.openReview()
  api.ready(rows, sections)
})
