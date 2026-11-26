import { BrowserWindow, type Rectangle } from 'electron'
import { desktopStrategy } from './store'
import {
  HWND_BOTTOM,
  HWND_NOTOPMOST,
  SWP_NOACTIVATE,
  SWP_NOMOVE,
  SWP_NOSIZE,
  GWLP_HWNDPARENT,
  asHwnd,
  enumWindows,
  findWindow,
  findWindowEx,
  foregroundWindow,
  hideFromAltTab,
  sendMessageTimeout,
  setWindowLongPtr,
  setWindowPos,
  windowClass
} from './win32'

const PLACE = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE

function hwndOf(win: BrowserWindow): bigint | null {
  return asHwnd(win.getNativeWindowHandle().readBigUInt64LE(0))
}

function ownsDesktopIcons(hwnd: bigint): boolean {
  if (findWindowEx(hwnd, null, 'SHELLDLL_DefView', null)) return true
  let child = findWindowEx(hwnd, null, null, null)
  for (let guard = 0; child && guard < 64; guard++) {
    if (findWindowEx(child, null, 'SHELLDLL_DefView', null)) return true
    child = findWindowEx(hwnd, child, null, null)
  }
  return false
}

/** Owner = Progman, sonra HWND_BOTTOM. İkonların üstünde, normal pencerelerin altında. */
export function strategyA(hwnd: bigint): boolean {
  const progman = findWindow('Progman', null)
  if (progman == null) return false
  setWindowLongPtr(hwnd, GWLP_HWNDPARENT, progman)
  hideFromAltTab(hwnd)
  setWindowPos(hwnd, HWND_NOTOPMOST)
  return setWindowPos(hwnd, HWND_BOTTOM, PLACE)
}

/**
 * WorkerW hilesi. Halıyı ikonların altına gömecek yerleştirmeyi reddeder.
 * İkon penceresinin hemen üstünde bir yer varsa oraya koyar.
 */
export function strategyB(hwnd: bigint): boolean {
  const progman = findWindow('Progman', null)
  if (progman == null) return false
  sendMessageTimeout(progman, 0x052c, 0xdn, 0x1n)
  const ordered: bigint[] = []
  enumWindows((handle) => {
    ordered.push(handle)
    return true
  })
  const iconIndex = ordered.findIndex((handle) => ownsDesktopIcons(handle))
  if (iconIndex <= 0) return false
  const above = ordered[iconIndex - 1]
  if (above == null) return false
  hideFromAltTab(hwnd)
  setWindowPos(hwnd, HWND_NOTOPMOST)
  return setWindowPos(hwnd, above, PLACE)
}

/** Win+D masaüstünü öne alınca halıyı geri getirir. */
export function strategyC(win: BrowserWindow, reapply: () => void): boolean {
  const fg = foregroundWindow()
  if (fg == null || win.isDestroyed()) return false
  const name = windowClass(fg)
  if (name !== 'WorkerW' && name !== 'Progman') return false
  if (!win.isVisible()) win.showInactive()
  reapply()
  return true
}

function apply(win: BrowserWindow): 'A' | 'B' | null {
  const hwnd = hwndOf(win)
  if (hwnd == null) return null
  if (desktopStrategy() === 'B' && strategyB(hwnd)) return 'B'
  return strategyA(hwnd) ? 'A' : null
}

/** Seçili stratejiyi kurar ve z-sırası bozulunca yeniler. */
export function attachDesktopLayer(win: BrowserWindow, bounds: () => Rectangle): void {
  let logged = false
  const sink = (): void => {
    if (win.isDestroyed()) return
    const used = apply(win)
    if (!logged) {
      logged = true
      console.log(used ? `desktop layer: ${used}` : 'desktop layer: failed')
    }
  }
  sink()
  const keepDown = setInterval(() => {
    if (win.isDestroyed()) return
    const next = bounds()
    const now = win.getBounds()
    if (now.x !== next.x || now.y !== next.y || now.width !== next.width || now.height !== next.height) {
      win.setBounds(next)
    }
    sink()
  }, 1000)
  const guard = setInterval(() => {
    if (!win.isDestroyed()) strategyC(win, sink)
  }, 250)
  win.on('focus', sink)
  win.on('blur', sink)
  win.on('show', sink)
  win.on('closed', () => {
    clearInterval(keepDown)
    clearInterval(guard)
  })
}
