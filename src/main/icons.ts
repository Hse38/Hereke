import koffi from 'koffi'
import { clientToScreen, enumWindows, findWindow, findWindowEx, windowClass } from './win32'

export interface RawIcons {
  /** İkon genişliği, fiziksel piksel. */
  iconSize: number
  /** İkon merkezleri, fiziksel ekran pikseli. */
  centers: { x: number; y: number }[]
}

const user32 = koffi.load('user32.dll')
const kernel32 = koffi.load('kernel32.dll')
const advapi32 = koffi.load('advapi32.dll')

const GetWindowThreadProcessId = user32.func(
  'uint32 __stdcall GetWindowThreadProcessId(void *hWnd, _Out_ uint32 *lpdwProcessId)'
)
const SendMessageW = user32.func('intptr_t __stdcall SendMessageW(void *hWnd, uint Msg, uintptr_t wParam, intptr_t lParam)')
const SendMessageTimeoutW = user32.func(
  'uintptr_t __stdcall SendMessageTimeoutW(void *hWnd, uint Msg, uintptr_t wParam, intptr_t lParam, uint fuFlags, uint uTimeout, _Out_ uintptr_t *lpdwResult)'
)
const OpenProcess = kernel32.func('void * __stdcall OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint32 dwProcessId)')
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(void *hObject)')
const VirtualAllocEx = kernel32.func(
  'void * __stdcall VirtualAllocEx(void *hProcess, void *lpAddress, uintptr dwSize, uint flAllocationType, uint flProtect)'
)
const VirtualFreeEx = kernel32.func(
  'bool __stdcall VirtualFreeEx(void *hProcess, void *lpAddress, uintptr dwSize, uint dwFreeType)'
)
const ReadProcessMemory = kernel32.func(
  'bool __stdcall ReadProcessMemory(void *hProcess, void *lpBaseAddress, _Out_ uint8_t *lpBuffer, uintptr nSize, _Out_ uintptr *lpNumberOfBytesRead)'
)
const WriteProcessMemory = kernel32.func(
  'bool __stdcall WriteProcessMemory(void *hProcess, void *lpBaseAddress, uint8_t *lpBuffer, uintptr nSize, _Out_ uintptr *lpNumberOfBytesWritten)'
)
const RegGetValueW = advapi32.func(
  'int __stdcall RegGetValueW(intptr_t hkey, str16 lpSubKey, str16 lpValue, uint dwFlags, uint32 *pdwType, uint8_t *pvData, uint32 *pcbData)'
)

const LVM_GETITEMCOUNT = 0x1004
const LVM_GETITEMRECT = 0x100e
const LVIR_ICON = 1
const PROCESS_VM = 0x0008 | 0x0010 | 0x0020 | 0x0400
const MEM_COMMIT = 0x1000
const MEM_RESERVE = 0x2000
const MEM_RELEASE = 0x8000
const PAGE_READWRITE = 0x04
const SMTO_ABORTIFHUNG = 0x0002
const HKEY_CURRENT_USER = 0x80000001n
const RRF_RT_REG_DWORD = 0x00000010

const empty: RawIcons = { iconSize: 32, centers: [] }

function asPtr(value: unknown): bigint | null {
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

function desktopIconsHidden(): boolean {
  try {
    const data = Buffer.alloc(4)
    const size = Buffer.alloc(4)
    size.writeUInt32LE(4, 0)
    const code = RegGetValueW(
      HKEY_CURRENT_USER,
      'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
      'HideIcons',
      RRF_RT_REG_DWORD,
      null,
      data,
      size
    ) as number
    if (code !== 0) return false
    return data.readUInt32LE(0) === 1
  } catch {
    return false
  }
}

function listViewOf(parent: bigint): bigint | null {
  const def = findWindowEx(parent, null, 'SHELLDLL_DefView', null)
  if (!def) return null
  return findWindowEx(def, null, 'SysListView32', null)
}

function desktopListViews(): bigint[] {
  const found: bigint[] = []
  const progman = findWindow('Progman', null)
  if (progman) {
    const list = listViewOf(progman)
    if (list) found.push(list)
  }
  enumWindows((hwnd) => {
    if (windowClass(hwnd) !== 'WorkerW') return true
    const list = listViewOf(hwnd)
    if (list) found.push(list)
    return true
  })
  return found
}

function message(hwnd: bigint, msg: number, wparam: bigint, lparam: bigint): bigint {
  const result = [0n]
  SendMessageTimeoutW(hwnd, msg, wparam, lparam, SMTO_ABORTIFHUNG, 400, result)
  return result[0] ?? 0n
}

function itemCount(hwnd: bigint): number {
  const direct = Number(SendMessageW(hwnd, LVM_GETITEMCOUNT, 0n, 0n))
  const timed = Number(message(hwnd, LVM_GETITEMCOUNT, 0n, 0n))
  return Math.max(0, direct || 0, timed || 0)
}

function readList(list: bigint): RawIcons {
  const pid = [0]
  GetWindowThreadProcessId(list, pid)
  const processId = pid[0] ?? 0
  if (!processId) return empty
  const process = asPtr(OpenProcess(PROCESS_VM, false, processId))
  if (!process) return empty
  const remote = asPtr(VirtualAllocEx(process, null, 16, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE))
  if (!remote) {
    CloseHandle(process)
    return empty
  }
  try {
    const count = itemCount(list)
    if (!Number.isFinite(count) || count <= 0) return empty
    const limit = Math.min(count, 400)
    const centers: { x: number; y: number }[] = []
    let width = 0
    const buf = Buffer.alloc(16)
    const wrote = [0n]
    const read = [0n]
    for (let i = 0; i < limit; i++) {
      buf.writeInt32LE(LVIR_ICON, 0)
      buf.writeInt32LE(0, 4)
      buf.writeInt32LE(0, 8)
      buf.writeInt32LE(0, 12)
      if (WriteProcessMemory(process, remote, buf, 16, wrote) !== true) continue
      message(list, LVM_GETITEMRECT, BigInt(i), remote)
      if (ReadProcessMemory(process, remote, buf, 16, read) !== true) continue
      const left = buf.readInt32LE(0)
      const top = buf.readInt32LE(4)
      const right = buf.readInt32LE(8)
      const bottom = buf.readInt32LE(12)
      if (right <= left || bottom <= top) continue
      const a = clientPoint(list, left, top)
      const b = clientPoint(list, right, bottom)
      if (!a || !b) continue
      centers.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      width = Math.max(width, b.x - a.x)
    }
    return { iconSize: width > 0 ? width : 32, centers }
  } finally {
    VirtualFreeEx(process, remote, 0, MEM_RELEASE)
    CloseHandle(process)
  }
}

let reportedEmpty = false

/** Masaüstü ikonlarının merkezleri. Gizliyse veya okunamazsa boş liste. */
export function readDesktopIcons(): RawIcons {
  try {
    if (desktopIconsHidden()) return empty
    let best = empty
    const lists = desktopListViews()
    for (const list of lists) {
      const read = readList(list)
      if (read.centers.length > best.centers.length) best = read
    }
    if (!reportedEmpty && best.centers.length === 0) {
      reportedEmpty = true
      console.log(`icons empty lists=${lists.length} counts=${lists.map((list) => itemCount(list)).join(',')}`)
    }
    return best
  } catch (err) {
    console.error('ikonlar okunamadı', err)
    return empty
  }
}

function clientPoint(hwnd: bigint, x: number, y: number): { x: number; y: number } | null {
  return clientToScreen(hwnd, x, y)
}
