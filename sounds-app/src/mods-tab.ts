import type { AccountId, ApplyResult, ModsApi, ModsView, ReviewResult, Snapshot } from './api'
import { editQueue } from './edit-queue'
import { openPopupIn, previewBlock, previewLoop, reopenPopup } from './mods-preview'
import type { ModSpec, OptionSpec } from './mods/catalog'
import type { FocusedField } from './redraw-keep'
import { keepAcrossRedraw } from './redraw-keep'
import { loadMods } from './startup'

// The Mod settings tab: an account switch, one section per mod of this repo
// with options, and a bar of staged changes. Every edit only stages (main
// writes staging.json); Review & Apply shows every change and the checks'
// verdict, and only the Apply button there writes a settings.json.

const APPLIED = 'Applied. New sessions use it; a session already open may need /reload-plugins or a restart.'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (Node | string)[]) {
  const node = document.createElement(tag)
  const { class: cls, ...rest } = props
  if (cls) node.className = cls
  Object.assign(node, rest)
  node.append(...kids)
  return node
}

/** A value as the user reads it. */
export const shown = (v: unknown): string => {
  if (v === undefined || v === null) return '(unset)'
  if (typeof v === 'boolean') return v ? 'on' : 'off'
  if (v === '') return '(empty)'
  return typeof v === 'string' ? v : JSON.stringify(v)
}

const countText = (n: number) => (n === 0 ? 'No changes waiting' : `${n} change${n === 1 ? '' : 's'} waiting`)

export function modsTab(api: ModsApi, onCount: (n: number) => void) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const list = $('mod-list')
  const path = $('account-path')
  const problem = $('account-problem')
  const applied = $('applied')
  const loadError = $('mods-error')
  const count = $('staged-count')
  const reviewButton = $<HTMLButtonElement>('review')
  const discardButton = $<HTMLButtonElement>('discard')
  const panel = $('review-panel')
  const body = $('review-body')
  const applyButton = $<HTMLButtonElement>('review-apply')
  const accountButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-account]')]
  const pane = $('mods-pane')
  // One animation loop for every preview, stopped while the window or the tab is hidden.
  const loop = previewLoop(() => !document.hidden && !pane.hidden)

  let view: ModsView | null = null
  let isLoaded = false
  let account: AccountId = 'personal'
  // What the open review would write; Apply sends exactly this back.
  let reviewed: Snapshot | null = null

  // Staged options no longer offered count too, so Review can show and refuse them.
  const countFor = (v: ModsView, id: AccountId) =>
    Object.values(v.staged[id]).reduce((m, o) => m + Object.keys(o).length, 0) + v.stale.filter(s => s.account === id).length
  const stagedCount = (v: ModsView) => countFor(v, 'personal') + countFor(v, 'team')

  function take(v: ModsView) {
    view = v
    draw()
  }

  // Every edit is kept and staged in turn, in the account shown when it was
  // made; the tab redraws once nothing is left waiting.
  const edits = editQueue(e => api.stage(e.account, e.mod, e.option, e.value), take)
  const stage = (mod: string, option: string, value: unknown) => edits.push({ account, mod, option, value })

  function control(mod: ModSpec, option: string, spec: OptionSpec, value: unknown, isOff: boolean): HTMLElement {
    const label = `${mod.name}: ${spec.title || option}`
    if (spec.type === 'boolean') {
      const input = el('input', { type: 'checkbox', checked: value === true, disabled: isOff })
      input.setAttribute('aria-label', label)
      input.dataset.option = option
      input.addEventListener('change', () => stage(mod.name, option, input.checked))
      return el('label', { class: 'switch' }, input, el('span', { class: 'track' }, el('span', { class: 'knob' })))
    }
    if (spec.type === 'string' && spec.options !== undefined) {
      const select = el('select', { disabled: isOff })
      for (const o of spec.options) select.append(el('option', { value: o, textContent: o, selected: o === value }))
      // A value the file holds that is no longer a choice still shows.
      if (typeof value === 'string' && !spec.options.includes(value)) select.prepend(el('option', { value, textContent: `${value} (not a choice)`, selected: true, disabled: true }))
      select.setAttribute('aria-label', label)
      select.dataset.option = option
      select.addEventListener('change', () => stage(mod.name, option, select.value))
      return select
    }
    // A field's `drawn` is what it held when drawn or last staged: typing that
    // differs is not staged yet, and a redraw keeps it (redraw-keep.ts). It
    // stages on change and on leaving it, once per value: a value a redraw put
    // back is staged when the field is left, even with no change event.
    if (spec.type === 'number') {
      const input = el('input', { type: 'number', value: typeof value === 'number' ? String(value) : '', disabled: isOff, class: 'number' })
      if (spec.min !== undefined) input.min = String(spec.min)
      if (spec.max !== undefined) input.max = String(spec.max)
      input.setAttribute('aria-label', label)
      input.dataset.option = option
      input.dataset.drawn = input.value
      const commit = () => {
        if (input.value === input.dataset.drawn) return
        const n = input.valueAsNumber
        const fits = Number.isFinite(n) && (spec.min === undefined || n >= spec.min) && (spec.max === undefined || n <= spec.max)
        input.classList.toggle('invalid', !fits)
        input.title = fits ? '' : `A number${spec.min !== undefined ? ` from ${spec.min}` : ''}${spec.max !== undefined ? ` up to ${spec.max}` : ''}`
        if (!fits) return
        input.dataset.drawn = input.value
        stage(mod.name, option, n)
      }
      input.addEventListener('change', commit)
      input.addEventListener('blur', commit)
      return input
    }
    const input = el('input', { type: 'text', value: typeof value === 'string' ? value : '', disabled: isOff, class: 'text', spellcheck: false })
    input.setAttribute('aria-label', label)
    input.dataset.option = option
    input.dataset.drawn = input.value
    const commit = () => {
      if (input.value === input.dataset.drawn) return
      input.dataset.drawn = input.value
      stage(mod.name, option, input.value)
    }
    input.addEventListener('change', commit)
    input.addEventListener('blur', commit)
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') input.blur()
    })
    return input
  }

  function section(v: ModsView, mod: ModSpec, accountProblem: string | null) {
    const isLoaded = v.loaded[account][mod.name] === true
    const isOff = !isLoaded || accountProblem !== null
    const key = v.keys[account][mod.name]!
    const staged = v.staged[account][key] ?? {}
    const rows = Object.entries(mod.options).map(([option, spec]) => {
      const current = v.current[account][mod.name]?.[option]
      const isStaged = Object.hasOwn(staged, option)
      const value = isStaged ? staged[option] : current
      return el(
        'div',
        { class: `option${isStaged ? ' changed' : ''}` },
        el(
          'div',
          { class: 'option-text' },
          el('span', { class: 'option-title' }, spec.title || option, isStaged ? el('span', { class: 'changed-tag' }, `changed · was ${shown(current)}`) : ''),
          spec.description ? el('span', { class: 'option-desc' }, spec.description) : '',
          el('span', { class: 'option-default' }, `Default: ${shown(spec.default)}`),
        ),
        el('div', { class: 'option-control' }, control(mod, option, spec, value, isOff)),
      )
    })
    const node = el(
      'section',
      { class: `mod${isLoaded ? '' : ' not-loaded'}` },
      el('h2', { class: 'mod-name' }, mod.name, isLoaded ? '' : el('span', { class: 'off-tag' }, 'not on in this account')),
      ...rows,
    )
    node.dataset.mod = mod.name
    // A preview reads the options as their controls show them (what Apply would write).
    const read = (option: string) => {
      const control = node.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-option="${CSS.escape(option)}"]`)
      if (control !== null) return control instanceof HTMLInputElement && control.type === 'checkbox' ? control.checked : control.value
      return Object.hasOwn(staged, option) ? staged[option] : v.current[account][mod.name]?.[option]
    }
    const preview = previewBlock(loop, mod.name, read, (option, value) => stage(mod.name, option, value), isOff)
    if (preview !== null) node.append(preview)
    return node
  }

  // The option control under the list that has the focus, as keepAcrossRedraw reads it.
  function focusedField(): FocusedField | null {
    const focused = document.activeElement
    if (!(focused instanceof HTMLInputElement || focused instanceof HTMLSelectElement) || !list.contains(focused)) return null
    const mod = focused.closest<HTMLElement>('section.mod')?.dataset.mod
    const option = focused.dataset.option
    if (mod === undefined || option === undefined) return null
    const isField = focused instanceof HTMLInputElement && (focused.type === 'text' || focused.type === 'number')
    const kind = isField ? (focused.type as 'text' | 'number') : 'other'
    const value = focused instanceof HTMLInputElement && focused.type === 'checkbox' ? String(focused.checked) : focused.value
    // A number field has no caret to read (its selectionStart is null).
    const at = focused instanceof HTMLInputElement && kind === 'text' ? [focused.selectionStart, focused.selectionEnd] : [null, null]
    const selection = at[0] !== null && at[1] !== null ? ([at[0], at[1]] as const) : null
    return { mod, option, kind, value, drawn: focused.dataset.drawn ?? value, selection }
  }

  function restoreField(kept: NonNullable<ReturnType<typeof keepAcrossRedraw>['field']>) {
    const section = list.querySelector<HTMLElement>(`section.mod[data-mod="${CSS.escape(kept.mod)}"]`)
    const control = section?.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-option="${CSS.escape(kept.option)}"]`)
    if (control === null || control === undefined || control.disabled) return
    if (kept.value !== null) control.value = kept.value
    control.focus({ preventScroll: true })
    if (kept.selection !== null && control instanceof HTMLInputElement && control.type === 'text') control.setSelectionRange(kept.selection[0], kept.selection[1])
  }

  function draw() {
    if (view === null) return
    const v = view
    const here = v.accounts.find(a => a.id === account)!
    for (const b of accountButtons) {
      const isHere = b.dataset.account === account
      b.classList.toggle('selected', isHere)
      b.setAttribute('aria-checked', String(isHere))
      const n = countFor(v, b.dataset.account as AccountId)
      b.textContent = `${v.accounts.find(a => a.id === b.dataset.account)?.label ?? b.dataset.account}${n > 0 ? ` (${n})` : ''}`
    }
    path.textContent = here.settingsPath
    path.title = here.settingsPath
    problem.hidden = here.problem === null
    problem.querySelector('span')!.textContent = here.problem ?? ''
    const top = list.scrollTop
    // Drawing anew replaces every control and pop-up: the open pop-up and the
    // field being typed in are put back as they were.
    const keep = keepAcrossRedraw({ popup: openPopupIn(list), field: focusedField() })
    loop.clear()
    list.replaceChildren(
      ...(v.catalog.length === 0 ? [el('p', { class: 'empty' }, 'No mod of this repo has options.')] : v.catalog.map(m => section(v, m, here.problem))),
    )
    list.scrollTop = top
    if (keep.reopen !== null) reopenPopup(list, keep.reopen)
    if (keep.field !== null) restoreField(keep.field)
    const n = stagedCount(v)
    count.textContent = countText(n)
    reviewButton.disabled = n === 0
    discardButton.disabled = n === 0
    onCount(n)
  }

  function showReview(r: ReviewResult) {
    const labelOf = (id: AccountId) => view?.accounts.find(a => a.id === id)?.label ?? id
    const table = el(
      'table',
      { class: 'changes' },
      el('thead', {}, el('tr', {}, ...['Account', 'Mod', 'Option', 'Now', 'New'].map(h => el('th', {}, h)))),
      el(
        'tbody',
        {},
        ...r.rows.map(row => {
          const spec = view?.catalog.find(m => m.name === row.mod)?.options[row.option]
          const isRefused = r.problems.some(p => p.account === row.account)
          return el(
            'tr',
            { class: isRefused ? 'refused' : '' },
            el('td', {}, labelOf(row.account)),
            el('td', {}, row.mod),
            el('td', {}, spec?.title || row.option),
            el('td', { class: 'from' }, row.isGone ? 'no longer an option' : shown(row.from)),
            el('td', { class: 'to' }, row.isGone ? '' : `→ ${shown(row.to)}`),
          )
        }),
      ),
    )
    const problems = r.problems.map(p => el('p', { class: 'problem' }, el('b', {}, `${labelOf(p.account)}: nothing will be written. `), p.reason))
    const okAccounts = new Set(r.rows.map(row => row.account).filter(a => !r.problems.some(p => p.account === a)))
    const checks = okAccounts.size > 0 ? el('p', { class: 'checks-ok' }, `Checks passed for ${[...okAccounts].map(labelOf).join(' and ')}.`) : ''
    body.replaceChildren(table, ...problems, checks)
    reviewed = r.snapshot
    applyButton.disabled = okAccounts.size === 0
    panel.hidden = false
    applyButton.focus()
  }

  function showApplied(result: ApplyResult) {
    const labelOf = (id: AccountId) => view?.accounts.find(a => a.id === id)?.label ?? id
    const lines: string[] = []
    if (result.applied.length > 0) lines.push(`${APPLIED} (${result.applied.map(labelOf).join(', ')})`)
    for (const p of result.problems) lines.push(`${labelOf(p.account)}: not applied — ${p.reason}`)
    applied.querySelector('span')!.textContent = lines.join(' ')
    applied.classList.toggle('danger', result.applied.length === 0)
    applied.classList.toggle('ok', result.applied.length > 0)
    applied.hidden = false
  }

  for (const b of accountButtons) {
    b.addEventListener('click', () => {
      account = b.dataset.account as AccountId
      draw()
    })
  }
  const openReview = async () => {
    applied.hidden = true
    // The review shows every edit made so far, so it waits for those still staging.
    await edits.idle()
    showReview(await api.review())
  }
  reviewButton.addEventListener('click', () => void openReview())
  discardButton.addEventListener('click', async () => {
    applied.hidden = true
    await edits.idle()
    take(await api.discard())
  })
  const closeReview = () => {
    panel.hidden = true
    reviewed = null
  }
  $('review-cancel').addEventListener('click', closeReview)
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeReview()
  })
  applyButton.addEventListener('click', async () => {
    if (reviewed === null) return
    applyButton.disabled = true
    const snapshot = reviewed
    reviewed = null
    const { result, view: v } = await api.apply(snapshot)
    panel.hidden = true
    take(v)
    showApplied(result)
  })
  $('applied-close').addEventListener('click', () => {
    applied.hidden = true
  })

  return {
    /** Never throws: a failure shows in this tab only. */
    async refresh(): Promise<boolean> {
      isLoaded = await loadMods(() => api.view(), take, message => {
        loadError.hidden = message === null
        loadError.querySelector('span')!.textContent = message ?? ''
        // Nothing to review or discard from a tab that didn't load; draw() sets them again.
        if (message !== null) {
          reviewButton.disabled = true
          discardButton.disabled = true
        }
      })
      return isLoaded
    },
    isLoaded: () => isLoaded,
    sections: () => list.querySelectorAll('section.mod').length,
    /** Starts the previews' loop again once the tab shows. */
    wake: () => loop.wake(),
    /** Scrolls a mod's section to the top of the list (checks: --focus). */
    focus(mod: string) {
      const node = list.querySelector<HTMLElement>(`section.mod[data-mod="${CSS.escape(mod)}"]`)
      // Only the list scrolls: scrollIntoView would move the page under the tabs too.
      if (node !== null) list.scrollTop += node.getBoundingClientRect().top - list.getBoundingClientRect().top - 12
    },
    openReview,
  }
}
