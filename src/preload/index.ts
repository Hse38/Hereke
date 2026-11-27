import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { BootState, MeshState, PlacementDTO, RugCommand } from '../shared/state'
import type { Features } from '../shared/features'
import type { TuningDTO } from '../shared/tuning'

contextBridge.exposeInMainWorld('rug', {
  setCapture(capture: boolean) {
    ipcRenderer.send('rug:capture', capture)
  },
  boot(): Promise<BootState> {
    return ipcRenderer.invoke('rug:boot')
  },
  pickPattern(id: string) {
    ipcRenderer.send('rug:pick', id)
  },
  deletePattern(id: string) {
    ipcRenderer.send('rug:delete', id)
  },
  addPattern() {
    ipcRenderer.send('rug:add')
  },
  savePlacement(placement: PlacementDTO) {
    ipcRenderer.send('rug:placement', placement)
  },
  setHidden(hidden: boolean) {
    ipcRenderer.send('rug:hidden', hidden)
  },
  setTuning(tuning: TuningDTO, rebuild: boolean) {
    ipcRenderer.send('rug:tuning', tuning, rebuild)
  },
  resetTuning() {
    ipcRenderer.send('rug:tuning-reset')
  },
  copyTuning() {
    ipcRenderer.send('rug:tuning-copy')
  },
  setFeatures(features: Features) {
    ipcRenderer.send('rug:features', features)
  },
  requestIcons() {
    ipcRenderer.send('rug:icons-request')
  },
  onIcons(cb: (centers: { x: number; y: number }[], iconSize: number) => void) {
    const listener = (_event: IpcRendererEvent, centers: { x: number; y: number }[], iconSize: number) =>
      cb(centers, iconSize)
    ipcRenderer.on('rug:icons', listener)
    return () => ipcRenderer.removeListener('rug:icons', listener)
  },
  onCursor(cb: (x: number, y: number) => void) {
    const listener = (_event: IpcRendererEvent, x: number, y: number) => cb(x, y)
    ipcRenderer.on('rug:cursor', listener)
    return () => ipcRenderer.removeListener('rug:cursor', listener)
  },
  onCommand(cb: (cmd: RugCommand) => void) {
    const listener = (_event: IpcRendererEvent, cmd: RugCommand) => cb(cmd)
    ipcRenderer.on('rug:command', listener)
    return () => ipcRenderer.removeListener('rug:command', listener)
  },
  pointer(type: 'down' | 'move' | 'up', x: number, y: number, button: number) {
    ipcRenderer.send('rug:pointer', type, x, y, button)
  },
  onPointer(cb: (type: 'down' | 'move' | 'up', x: number, y: number, button: number) => void) {
    const listener = (_event: IpcRendererEvent, type: 'down' | 'move' | 'up', x: number, y: number, button: number) =>
      cb(type, x, y, button)
    ipcRenderer.on('rug:pointer', listener)
    return () => ipcRenderer.removeListener('rug:pointer', listener)
  },
  publishMesh(mesh: MeshState) {
    ipcRenderer.send('rug:mesh', mesh)
  },
  requestMesh() {
    ipcRenderer.send('rug:mesh-ask')
  },
  onMesh(cb: (mesh: MeshState) => void) {
    const listener = (_event: IpcRendererEvent, mesh: MeshState) => cb(mesh)
    ipcRenderer.on('rug:mesh', listener)
    return () => ipcRenderer.removeListener('rug:mesh', listener)
  }
})
