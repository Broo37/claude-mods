import { contextBridge, ipcRenderer } from 'electron'

import { CH } from './api'
import type { Change, ModsApi, SoundsApi, View } from './api'
import { clipUrlOf } from './clip-link'

// The window's whole reach: these calls, nothing else of Node or Electron.

const api: SoundsApi = {
  view: () => ipcRenderer.invoke(CH.view),
  change: (c: Change) => ipcRenderer.invoke(CH.change, c),
  reset: () => ipcRenderer.invoke(CH.reset),
  removeMuteFile: () => ipcRenderer.invoke(CH.removeMuteFile),
  pickFolder: () => ipcRenderer.invoke(CH.pickFolder),
  onOutsideChange: cb => {
    ipcRenderer.on(CH.outsideChange, (_e, v: View) => cb(v))
  },
  clipUrl: clipUrlOf,
  ready: (rows, modSections) => ipcRenderer.send(CH.ready, rows, modSections),
}

const mods: ModsApi = {
  view: () => ipcRenderer.invoke(CH.modsView),
  stage: (account, mod, option, value) => ipcRenderer.invoke(CH.modsStage, account, mod, option, value),
  discard: account => ipcRenderer.invoke(CH.modsDiscard, account),
  review: () => ipcRenderer.invoke(CH.modsReview),
  apply: snapshot => ipcRenderer.invoke(CH.modsApply, snapshot),
}

contextBridge.exposeInMainWorld('sounds', api)
contextBridge.exposeInMainWorld('mods', mods)
