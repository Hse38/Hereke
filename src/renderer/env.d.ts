import type { BootState, MeshState, PlacementDTO, RugCommand } from '../shared/state'
import type { Features } from '../shared/features'
import type { TuningDTO } from '../shared/tuning'

declare global {
  interface ImportMetaEnv {
    readonly BASE_URL: string
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv
  }

  interface Window {
    rug?: {
      setCapture(capture: boolean): void
      boot(): Promise<BootState>
      pickPattern(id: string): void
      deletePattern(id: string): void
      addPattern(): void
      savePlacement(placement: PlacementDTO): void
      setHidden(hidden: boolean): void
      setTuning(tuning: TuningDTO, rebuild: boolean): void
      resetTuning(): void
      copyTuning(): void
      setFeatures(features: Features): void
      requestIcons(): void
      onIcons(cb: (centers: { x: number; y: number }[], iconSize: number) => void): () => void
      onCursor(cb: (x: number, y: number) => void): () => void
      onCommand(cb: (cmd: RugCommand) => void): () => void
      pointer(type: 'down' | 'move' | 'up', x: number, y: number, button: number): void
      onPointer(cb: (type: 'down' | 'move' | 'up', x: number, y: number, button: number) => void): () => void
      publishMesh(mesh: MeshState): void
      requestMesh(): void
      onMesh(cb: (mesh: MeshState) => void): () => void
    }
  }
}

export {}
