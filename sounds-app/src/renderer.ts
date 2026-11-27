import { EVENTS } from '../../sounds/hooks/events'
import type { SoundsApi } from './api'

const api = (window as unknown as { sounds: SoundsApi }).sounds
const root = document.getElementById('app')!
void api.view().then(() => {
  for (const e of EVENTS) {
    const row = document.createElement('div')
    row.className = 'row'
    row.textContent = e.label
    root.append(row)
  }
  api.ready(root.querySelectorAll('.row').length)
})
