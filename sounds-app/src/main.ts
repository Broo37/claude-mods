import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, protocol } from 'electron'
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { EVENTS } from '../../sounds/hooks/events'
import { CH } from './api'
import type { AccountId } from './api'
import { checkedClip, CLIP_SCHEME, clipNameOf } from './clip-url'
import { readCatalog } from './mods/catalog'
import { modsService } from './mods/service'
import type { ModsService } from './mods/service'
import { applyChange, pathsFor, readView, removeMuteFile, resetBad } from './store'
import type { Change, View } from './store'

// The Claude Mods window: one per machine. Its Sounds tab reads and edits
// sounds.json, the file the sounds mod and its player read on every play; its
// Mod settings tab stages options of this repo's mods and writes them to each
// account's settings.json only on Apply (src/mods/).
//
// Flags: --smoke loads the window, waits for it to draw every moment row and,
// on the Mod settings tab, one section per mod of the catalog, prints
// `smoke ok` and quits (1 after 15 s). --shot <file.png> does the same and
// saves a picture of the window; --tab mods takes it of the Mod settings tab,
// and --review with the review panel open; --focus <mod> scrolls that mod's
// section (and its preview) to the top first; --looks also opens its
// animations pop-up, and --bigger opens the focused mod's preview pop-up
// (spinner's animations, the others' "See it bigger…").
// --home <dir> (or SOUNDS_APP_HOME) points it at another home folder, for
// checks and tests; otherwise it is %USERPROFILE%.

const argv = process.argv
const isSmoke = argv.includes('--smoke')
const shotAt = argv.indexOf('--shot')
const shotPath = shotAt >= 0 ? argv[shotAt + 1] : undefined
const selectAt = argv.indexOf('--select')
const selectKey = selectAt >= 0 ? argv[selectAt + 1] : undefined
const tabAt = argv.indexOf('--tab')
const tab = tabAt >= 0 && argv[tabAt + 1] === 'mods' ? 'mods' : 'sounds'
const homeAt = argv.indexOf('--home')
const homeFlag = homeAt >= 0 ? argv[homeAt + 1] : undefined
const isCheck = isSmoke || shotPath !== undefined

const home = homeFlag || process.env.SOUNDS_APP_HOME || process.env.USERPROFILE || homedir()
const paths = pathsFor(home)

// The built files; the app folder is the one with package.json (Bun's
// bundle would bake in __dirname at build time).
const dist = () => join(app.getAppPath(), 'dist')
// The repo whose mods the Mod settings tab lists: the app folder's parent.
const repoRoot = () => join(app.getAppPath(), '..')

let win: BrowserWindow | null = null
let mods: ModsService

const isAccount = (a: unknown): a is AccountId => a === 'personal' || a === 'team'

protocol.registerSchemesAsPrivileged([{ scheme: CLIP_SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }])

// A check run must not take the lock from (or hand itself to) a window the
// user has open.
if (!isCheck && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win === null) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  void app.whenReady().then(start)
}

app.on('window-all-closed', () => app.quit())

const notFound = () => new Response('not found', { status: 404 })

// Only an .mp3 directly in the clips folder, which is read from the file at
// each request so a folder change counts at once; never a link (checkedClip).
async function serveClip(request: Request): Promise<Response> {
  const name = clipNameOf(request.url)
  if (name === null) return notFound()
  const { sounds, isUnreadable } = await readView(paths)
  // Unreadable, the folder is the default one, not the user's.
  if (isUnreadable) return notFound()
  const path = await checkedClip(sounds.folder, name)
  if (path === null) return notFound()
  return net.fetch(pathToFileURL(path).toString(), { headers: request.headers })
}

// What the window last saw, so the poll only speaks when something moved.
let lastSeen = ''
const seen = (v: View) => {
  lastSeen = JSON.stringify(v)
  return v
}

async function poll() {
  if (win === null || win.isDestroyed()) return
  const v = await readView(paths).catch(() => null)
  if (v === null) return
  const sig = JSON.stringify(v)
  if (sig === lastSeen) return
  lastSeen = sig
  win.webContents.send(CH.outsideChange, v)
}

async function finishCheck(rows: number, modSections: number) {
  const mods = (await readCatalog(repoRoot())).length
  const isWhole = rows === EVENTS.length && modSections === mods
  const counts = `${rows} of ${EVENTS.length} rows, ${modSections} of ${mods} mod sections`
  if (shotPath !== undefined && win !== null) {
    // A moment for the fonts and the layout to settle before the picture; a
    // window that hasn't painted yet gets a few more tries.
    const shoot = async (triesLeft: number) => {
      try {
        if (win === null) throw new Error('the window closed')
        win.show()
        const image = await win.webContents.capturePage()
        if (image.isEmpty()) throw new Error('empty picture')
        await writeFile(shotPath, image.toPNG())
        console.log(`${isWhole ? 'smoke ok' : 'smoke failed'}: ${counts}, picture at ${shotPath}`)
        app.exit(isWhole ? 0 : 1)
      } catch (error) {
        if (triesLeft > 0) return void setTimeout(() => void shoot(triesLeft - 1), 1000)
        console.log(`smoke failed: no picture (${error instanceof Error ? error.message : String(error)})`)
        app.exit(1)
      }
    }
    setTimeout(() => void shoot(5), 1000)
    return
  }
  console.log(isWhole ? `smoke ok: ${counts}` : `smoke failed: ${counts}`)
  app.exit(isWhole ? 0 : 1)
}

function start() {
  nativeTheme.themeSource = 'system'
  protocol.handle(CLIP_SCHEME, serveClip)

  ipcMain.handle(CH.view, async () => seen(await readView(paths)))
  ipcMain.handle(CH.change, async (_e, c: Change) => seen(await applyChange(paths, c, Date.now())))
  ipcMain.handle(CH.reset, async () => seen(await resetBad(paths)))
  ipcMain.handle(CH.removeMuteFile, async () => seen(await removeMuteFile(paths)))
  ipcMain.handle(CH.pickFolder, async () => {
    const now = await readView(paths)
    const picked = await dialog.showOpenDialog(win!, {
      title: 'The folder with your clips',
      defaultPath: now.sounds.folder,
      properties: ['openDirectory'],
    })
    const folder = picked.filePaths[0]
    if (picked.canceled || folder === undefined) return seen(now)
    return seen(await applyChange(paths, { kind: 'folder', path: folder }, Date.now()))
  })
  ipcMain.on(CH.ready, (_e, rows: number, modSections: number) => {
    if (isCheck) void finishCheck(rows, modSections)
  })

  mods = modsService(home, repoRoot())
  ipcMain.handle(CH.modsView, () => mods.view())
  ipcMain.handle(CH.modsStage, (_e, account: unknown, mod: unknown, option: unknown, value: unknown) =>
    isAccount(account) && typeof mod === 'string' && typeof option === 'string' ? mods.stage(account, mod, option, value) : mods.view(),
  )
  ipcMain.handle(CH.modsDiscard, (_e, account: unknown) => mods.discard(isAccount(account) ? account : undefined))
  ipcMain.handle(CH.modsReview, () => mods.review())
  ipcMain.handle(CH.modsApply, (_e, snapshot: unknown) => mods.apply(snapshot as never))

  win = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 820,
    minHeight: 520,
    title: 'Claude Mods',
    show: !isCheck || shotPath !== undefined,
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1c1f' : '#f6f6f7',
    webPreferences: {
      preload: join(dist(), 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  win.removeMenu()
  win.on('closed', () => {
    win = null
  })
  // Links never open inside the window.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())

  const query: Record<string, string> = { tab }
  if (selectKey !== undefined) query.select = selectKey
  if (isCheck) query.check = '1'
  if (isCheck && argv.includes('--review')) query.review = '1'
  if (isCheck && argv.includes('--looks')) query.looks = '1'
  if (isCheck && argv.includes('--bigger')) query.bigger = '1'
  const focusAt = argv.indexOf('--focus')
  const focusMod = focusAt >= 0 ? argv[focusAt + 1] : undefined
  if (isCheck && focusMod !== undefined) query.focus = focusMod
  void win.loadFile(join(dist(), 'index.html'), { query })

  if (isCheck) {
    // A check run says why the window didn't draw.
    win.webContents.on('preload-error', (_e, path, error) => console.log(`preload error in ${path}: ${error.message}`))
    win.webContents.on('console-message', e => {
      if (e.level === 'error' || e.level === 'warning') console.log(`window ${e.level}: ${e.message}`)
    })
    win.webContents.on('did-fail-load', (_e, code, text) => console.log(`load failed: ${code} ${text}`))
    setTimeout(() => {
      console.log('smoke failed: the window did not draw within 15 s')
      app.exit(1)
    }, 15_000)
  }

  setInterval(() => void poll(), 1000)
}
