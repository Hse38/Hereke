import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  net,
  protocol,
  screen,
  Tray,
  type Rectangle
} from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { screenOrigin, screenToSim, type Desk } from '../shared/coords'
import { sanitizeFeatures, type Features } from '../shared/features'
import { localeOf, t, type Locale } from '../shared/i18n'
import type { MeshState, RugCommand, ScreenView } from '../shared/state'
import { placementOK } from '../shared/state'
import { sanitizeTuning, tuningText, type TuningDTO } from '../shared/tuning'
import { readDesktopIcons } from './icons'
import { attachDesktopLayer } from './desktopLayer'
import {
  defaultPattern,
  deleteUserPattern,
  importPattern,
  listPatterns,
  userPatternFile
} from './patterns'
import {
  loadStore,
  patternId,
  rugHidden,
  savedPlacement,
  setPatternId,
  setRugHidden,
  setSavedPlacement,
  setTuning,
  setFeatures,
  tuning,
  features
} from './store'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'rug',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  }
])

interface OverlayInfo {
  host: boolean
  bounds: Rectangle
  origin: { x: number; y: number }
  desktop: Desk
  screens: ScreenView[]
}

let overlays: BrowserWindow[] = []
let host: BrowserWindow | null = null
let settings: BrowserWindow | null = null
let tray: Tray | null = null
let locale: Locale = 'en'
let lastMesh: MeshState | null = null
let rebuilding = false
let layingOut = false
let layoutSig = ''
const infoById = new Map<number, OverlayInfo>()

function unionBounds(): Rectangle {
  const displays = screen.getAllDisplays()
  let x = Infinity
  let y = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const display of displays) {
    x = Math.min(x, display.bounds.x)
    y = Math.min(y, display.bounds.y)
    right = Math.max(right, display.bounds.x + display.bounds.width)
    bottom = Math.max(bottom, display.bounds.y + display.bounds.height)
  }
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) }
}

function send(cmd: RugCommand): void {
  for (const win of overlays) {
    if (!win.isDestroyed()) win.webContents.send('rug:command', cmd)
  }
  if (cmd.type === 'tuning' || cmd.type === 'features') {
    if (settings && !settings.isDestroyed()) settings.webContents.send('rug:command', cmd)
  }
}

function contains(bounds: Rectangle, x: number, y: number): boolean {
  return x >= bounds.x && y >= bounds.y && x < bounds.x + bounds.width && y < bounds.y + bounds.height
}

function preloadPath(): string {
  return join(__dirname, '../preload/index.cjs')
}

function iconFile(name: string): string {
  const packaged = join(app.getAppPath(), 'resources', name)
  if (existsSync(packaged)) return packaged
  return join(__dirname, '../../resources', name)
}

function trayImage() {
  const image = nativeImage.createFromPath(iconFile('icon-1024.png'))
  if (image.isEmpty()) return nativeImage.createEmpty()
  return image.resize({ width: 32, height: 32 })
}

function refreshTray(): void {
  if (!tray) return
  const hidden = rugHidden()
  const patterns = listPatterns(locale)
  const selected = patternId()
  const menu = Menu.buildFromTemplate([
    {
      label: hidden ? t(locale, 'show') : t(locale, 'hide'),
      click: () => send(hidden ? { type: 'show' } : { type: 'stow' })
    },
    { label: t(locale, 'center'), click: () => send({ type: 'reset' }) },
    {
      label: t(locale, 'pattern'),
      submenu: patterns.map((pattern) => ({
        label: pattern.title,
        type: 'radio' as const,
        checked: pattern.id === selected,
        click: () => {
          setPatternId(pattern.id)
          send({ type: 'pattern', id: pattern.id })
          refreshTray()
        }
      }))
    },
    { label: t(locale, 'settings'), click: () => openSettings() },
    { type: 'separator' },
    {
      label: t(locale, 'startup'),
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked })
      }
    },
    { type: 'separator' },
    { label: t(locale, 'quit'), click: () => app.quit() }
  ])
  tray.setContextMenu(menu)
}

function openSettings(): void {
  if (settings && !settings.isDestroyed()) {
    settings.show()
    settings.focus()
    return
  }
  const win = new BrowserWindow({
    width: 500,
    height: 920,
    minWidth: 440,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    title: t(locale, 'settingsTitle'),
    icon: iconFile('icon.ico'),
    backgroundColor: '#17211e',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  settings = win
  win.on('closed', () => {
    if (settings === win) settings = null
  })
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) win.show()
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/settings.html`)
  else void win.loadFile(join(__dirname, '../renderer/settings.html'))
}

function layoutSignature(): string {
  return screen
    .getAllDisplays()
    .map((display) => {
      const b = display.bounds
      return `${display.id}:${b.x},${b.y},${b.width},${b.height},${display.scaleFactor}`
    })
    .sort()
    .join('|')
}

function createWindows(): void {
  if (layingOut) return
  const next = layoutSignature()
  if (next === layoutSig && overlays.some((win) => !win.isDestroyed())) return
  layingOut = true
  rebuilding = true
  layoutSig = next
  for (const win of overlays) {
    if (!win.isDestroyed()) win.destroy()
  }
  overlays = []
  host = null
  infoById.clear()

  const displays = screen.getAllDisplays()
  const desktop = unionBounds()
  const primaryId = screen.getPrimaryDisplay().id
  const screens: ScreenView[] = displays.map((display) => ({
    origin: screenOrigin(display.bounds, desktop),
    size: { x: display.bounds.width, y: display.bounds.height }
  }))
  for (const display of displays) {
    const info: OverlayInfo = {
      host: display.id === primaryId,
      bounds: display.bounds,
      origin: screenOrigin(display.bounds, desktop),
      desktop,
      screens
    }
    const win = new BrowserWindow({
      ...display.bounds,
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      skipTaskbar: true,
      hasShadow: false,
      thickFrame: false,
      backgroundColor: '#00000000',
      show: false,
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false
      }
    })
    const contentsId = win.webContents.id
    infoById.set(contentsId, info)
    overlays.push(win)
    if (info.host) host = win
    win.setIgnoreMouseEvents(true, { forward: true })
    const bounds = display.bounds
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return
      win.showInactive()
      attachDesktopLayer(win, () => bounds)
    })
    win.on('closed', () => {
      infoById.delete(contentsId)
      overlays = overlays.filter((item) => item !== win)
      if (host === win) host = null
    })
    if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/overlay.html`)
    else void win.loadFile(join(__dirname, '../renderer/overlay.html'))
  }
  rebuilding = false
  layingOut = false
  console.log(`screens: ${displays.length}`)
}

function registerPatternProtocol(): void {
  protocol.handle('rug', (request) => {
    try {
      const url = new URL(request.url)
      if (url.hostname !== 'pattern') return new Response(null, { status: 404 })
      const stem = decodeURIComponent(url.pathname.replace(/^\//, ''))
      const file = userPatternFile(stem)
      if (!file) return new Response(null, { status: 404 })
      return net.fetch(pathToFileURL(file).href)
    } catch (err) {
      console.error('desen okunamadı', err)
      return new Response(null, { status: 404 })
    }
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => send({ type: 'show' }))
  app.whenReady().then(() => {
    locale = localeOf(app.getLocale())
    loadStore()
    registerPatternProtocol()
    createWindows()
    screen.on('display-added', () => createWindows())
    screen.on('display-removed', () => createWindows())
    tray = new Tray(trayImage())
    tray.setToolTip('Hereke')
    refreshTray()
    let lastCursor = ''
    setInterval(() => {
      if (!host || host.isDestroyed()) return
      const point = screen.getCursorScreenPoint()
      const key = `${point.x},${point.y}`
      if (key === lastCursor) return
      lastCursor = key
      host.webContents.send('rug:cursor', point.x, point.y)
    }, 32)
    setTimeout(() => pushIcons(true), 600)
    setInterval(() => pushIcons(false), 2000)
  })
}

ipcMain.handle('rug:boot', (event) => {
  const info = infoById.get(event.sender.id)
  const base = {
    locale,
    patternId: patternId(),
    patterns: listPatterns(locale),
    placement: savedPlacement(),
    hidden: rugHidden(),
    tuning: tuning(),
    features: features()
  }
  if (!info) {
    const desktop = unionBounds()
    return {
      ...base,
      host: false,
      bounds: desktop,
      origin: { x: 0, y: 0 },
      desktop,
      screens: [] as ScreenView[]
    }
  }
  return { ...base, ...info }
})

ipcMain.on('rug:capture', (event, capture: unknown) => {
  if (!host || host.isDestroyed() || event.sender !== host.webContents) return
  const point = screen.getCursorScreenPoint()
  const on = capture === true
  for (const win of overlays) {
    if (win.isDestroyed()) continue
    const info = infoById.get(win.webContents.id)
    const hit = on && info !== undefined && contains(info.bounds, point.x, point.y)
    if (hit) {
      win.setFocusable(true)
      win.setIgnoreMouseEvents(false)
    } else {
      win.setIgnoreMouseEvents(true, { forward: true })
      win.setFocusable(false)
    }
  }
})

ipcMain.on('rug:pointer', (event, type: unknown, x: unknown, y: unknown, button: unknown) => {
  if (!host || host.isDestroyed() || !infoById.has(event.sender.id)) return
  if (type !== 'down' && type !== 'move' && type !== 'up') return
  if (typeof x !== 'number' || typeof y !== 'number' || typeof button !== 'number') return
  host.webContents.send('rug:pointer', type, x, y, button)
})

ipcMain.on('rug:mesh', (event, mesh: unknown) => {
  if (!host || host.isDestroyed() || event.sender !== host.webContents) return
  if (!mesh || typeof mesh !== 'object') return
  const msg = mesh as MeshState
  lastMesh = msg
  for (const win of overlays) {
    if (win.isDestroyed() || win === host) continue
    win.webContents.send('rug:mesh', msg)
  }
})

ipcMain.on('rug:mesh-ask', (event) => {
  if (!lastMesh || !infoById.has(event.sender.id) || (host && event.sender === host.webContents)) return
  event.sender.send('rug:mesh', lastMesh)
})

ipcMain.on('rug:pick', (_event, id: unknown) => {
  if (typeof id !== 'string') return
  if (!listPatterns(locale).some((pattern) => pattern.id === id)) return
  setPatternId(id)
  send({ type: 'pattern', id })
  refreshTray()
})

ipcMain.on('rug:delete', (_event, id: unknown) => {
  if (typeof id !== 'string' || !deleteUserPattern(id)) return
  if (patternId() === id) setPatternId(defaultPattern)
  send({ type: 'patterns', patterns: listPatterns(locale), selected: patternId() })
  refreshTray()
})

ipcMain.on('rug:add', () => {
  void dialog
    .showOpenDialog({
      title: t(locale, 'chooseImage'),
      properties: ['openFile'],
      filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    })
    .then((result) => {
      const src = result.filePaths[0]
      if (result.canceled || !src) return
      const imported = importPattern(src)
      if (!imported) return
      setPatternId(imported.id)
      send({ type: 'patterns', patterns: listPatterns(locale), selected: imported.id })
      refreshTray()
    })
    .catch((err: unknown) => console.error('resim seçilemedi', err))
})

ipcMain.on('rug:placement', (_event, placement: unknown) => {
  if (placementOK(placement)) setSavedPlacement(placement)
})

ipcMain.on('rug:hidden', (_event, hidden: unknown) => {
  setRugHidden(hidden === true)
  refreshTray()
})

ipcMain.on('rug:tuning', (_event, value: unknown, rebuild: unknown) => {
  if (!value || typeof value !== 'object') return
  const next = sanitizeTuning(value as Partial<TuningDTO>)
  setTuning(next)
  send({ type: 'tuning', tuning: next, rebuild: rebuild === true })
})

ipcMain.on('rug:tuning-reset', () => {
  const next = sanitizeTuning(undefined)
  setTuning(next)
  send({ type: 'tuning', tuning: next, rebuild: true })
})

ipcMain.on('rug:tuning-copy', () => {
  clipboard.writeText(tuningText(tuning()))
})

let lastIconKey = ''
let lastIconCount = -1

function pushIcons(force: boolean): void {
  if (!host || host.isDestroyed()) return
  if (!features().bumps) {
    if (force || lastIconKey !== 'off') {
      lastIconKey = 'off'
      host.webContents.send('rug:icons', [], 0)
    }
    return
  }
  const raw = readDesktopIcons()
  const desktop = unionBounds()
  const centers = raw.centers.map((point) => {
    const dip = screen.screenToDipPoint({ x: Math.round(point.x), y: Math.round(point.y) })
    return screenToSim(dip.x, dip.y, desktop)
  })
  let iconSize = 48
  const first = raw.centers[0]
  if (raw.iconSize > 0 && first) {
    const a = screen.screenToDipPoint({ x: Math.round(first.x), y: Math.round(first.y) })
    const b = screen.screenToDipPoint({ x: Math.round(first.x + raw.iconSize), y: Math.round(first.y) })
    iconSize = Math.max(16, Math.abs(b.x - a.x))
  }
  const key = `${Math.round(iconSize)}|${centers.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`).join(';')}`
  if (!force && key === lastIconKey) return
  lastIconKey = key
  if (centers.length !== lastIconCount) {
    lastIconCount = centers.length
    console.log(`icons: ${centers.length}`)
  }
  host.webContents.send('rug:icons', centers, iconSize)
}

ipcMain.on('rug:icons-request', () => pushIcons(true))

ipcMain.on('rug:features', (_event, value: unknown) => {
  if (!value || typeof value !== 'object') return
  const next = sanitizeFeatures(value as Partial<Features>)
  setFeatures(next)
  send({ type: 'features', features: next })
  pushIcons(true)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !rebuilding && overlays.length === 0 && !settings) app.quit()
})
