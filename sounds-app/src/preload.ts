import { contextBridge, ipcRenderer } from 'electron'

import { CH } from './api'
import type { Change, SoundsApi, View } from './api'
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
  ready: rows => ipcRenderer.send(CH.ready, rows),
}

contextBridge.exposeInMainWorld('sounds', api)
