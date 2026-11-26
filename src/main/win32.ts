import koffi from 'koffi'

const user32 = koffi.load('user32.dll')

const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(void *hwnd, intptr_t lParam)')
const POINT = koffi.struct('POINT', { x: 'long', y: 'long' })
const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' })

const FindWindowW = user32.func('void * __stdcall FindWindowW(str16 lpClassName, str16 lpWindowName)')
const FindWindowExW = user32.func(
  'void * __stdcall FindWindowExW(void *hWndParent, void *hWndChildAfter, str16 lpszClass, str16 lpszWindow)'
)
const SetWindowPos = user32.func(
  'bool __stdcall SetWindowPos(void *hWnd, void *hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags)'
)
const SetWindowLongPtrW = user32.func('intptr_t __stdcall SetWindowLongPtrW(void *hWnd, int nIndex, intptr_t dwNewLong)')
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(void *hWnd, int nIndex)')
const SendMessageTimeoutW = user32.func(
  'uintptr_t __stdcall SendMessageTimeoutW(void *hWnd, uint Msg, uintptr_t wParam, intptr_t lParam, uint fuFlags, uint uTimeout, uintptr_t *lpdwResult)'
)
const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *lpEnumFunc, intptr_t lParam)')
const GetClassNameW = user32.func('int __stdcall GetClassNameW(void *hWnd, uint16_t *lpClassName, int nMaxCount)')
const GetForegroundWindow = user32.func('void * __stdcall GetForegroundWindow()')
const ClientToScreen = user32.func('ClientToScreen', 'bool', ['void *', koffi.pointer(POINT)])
const GetWindowRect = user32.func('GetWindowRect', 'bool', ['void *', koffi.pointer(RECT)])

export const GWLP_HWNDPARENT = -8
export const GWL_EXSTYLE = -20
export const HWND_BOTTOM = 1n
export const HWND_NOTOPMOST = -2n
export const SWP_NOSIZE = 0x0001
export const SWP_NOMOVE = 0x0002
export const SWP_NOACTIVATE = 0x0010
export const WS_EX_TOPMOST = 0x00000008
export const WS_EX_TOOLWINDOW = 0x00000080
export const WS_EX_APPWINDOW = 0x00040000
export const WS_EX_NOACTIVATE = 0x08000000
export const SMTO_NORMAL = 0

const PLACE = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE

export function asHwnd(value: unknown): bigint | null {
  if (typeof value === 'bigint') return value === 0n ? null : value
  if (typeof value === 'number') return value === 0 ? null : BigInt(value)
  if (value == null) return null
  try {
    const addr = koffi.address(value)
    return addr === 0n ? null : addr
  } catch {
    return null
  }
}

export function findWindow(className: string | null, windowName: string | null): bigint | null {
  return asHwnd(FindWindowW(className, windowName))
}

export function findWindowEx(
  parent: bigint | null,
  after: bigint | null,
  className: string | null,
  windowName: string | null
): bigint | null {
  return asHwnd(FindWindowExW(parent, after, className, windowName))
}

export function setWindowPos(hwnd: bigint, insertAfter: bigint, flags = PLACE): boolean {
  return SetWindowPos(hwnd, insertAfter, 0, 0, 0, 0, flags) === true
}

export function getWindowLongPtr(hwnd: bigint, index: number): bigint {
  const value = GetWindowLongPtrW(hwnd, index) as bigint | number
  return typeof value === 'bigint' ? value : BigInt(value)
}

export function setWindowLongPtr(hwnd: bigint, index: number, value: bigint): void {
  SetWindowLongPtrW(hwnd, index, value)
}

export function sendMessageTimeout(
  hwnd: bigint,
  msg: number,
  wparam: bigint,
  lparam: bigint
): void {
  const result = [0n]
  SendMessageTimeoutW(hwnd, msg, wparam, lparam, SMTO_NORMAL, 1000, result)
}

export function enumWindows(visit: (hwnd: bigint) => boolean): void {
  const callback = koffi.register((hwnd: unknown) => {
    const handle = asHwnd(hwnd)
    if (handle == null) return true
    return visit(handle)
  }, koffi.pointer(EnumWindowsProc))
  try {
    EnumWindows(callback, 0)
  } finally {
    koffi.unregister(callback)
  }
}

export function windowClass(hwnd: bigint): string {
  const buf = Buffer.alloc(512)
  const written = GetClassNameW(hwnd, buf, 255) as number
  if (written <= 0) return ''
  return buf.toString('utf16le', 0, written * 2)
}

export function foregroundWindow(): bigint | null {
  return asHwnd(GetForegroundWindow())
}

export function clientToScreen(hwnd: bigint, x: number, y: number): { x: number; y: number } | null {
  const point = { x, y }
  if (ClientToScreen(hwnd, point) !== true) return null
  return point
}

export function windowRect(hwnd: bigint): { left: number; top: number; right: number; bottom: number } | null {
  const rect = { left: 0, top: 0, right: 0, bottom: 0 }
  if (GetWindowRect(hwnd, rect) !== true) return null
  return rect
}

export function hideFromAltTab(hwnd: bigint): void {
  const style = Number(getWindowLongPtr(hwnd, GWL_EXSTYLE) & 0xffffffffn)
  const next = (style | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW & ~WS_EX_NOACTIVATE & ~WS_EX_TOPMOST
  setWindowLongPtr(hwnd, GWL_EXSTYLE, BigInt(next >>> 0))
}
