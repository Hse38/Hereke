import type { Features } from './features'
import type { TuningDTO } from './tuning'

export interface PlacementDTO {
  center: { x: number; y: number }
  angle: number
  size: { x: number; y: number }
}

export interface PatternInfo {
  id: string
  title: string
  url: string
  removable: boolean
}

export interface DeskRect {
  x: number
  y: number
  width: number
  height: number
}

export interface ScreenView {
  origin: { x: number; y: number }
  size: { x: number; y: number }
}

export interface BootState {
  locale: 'tr' | 'en'
  patternId: string
  patterns: PatternInfo[]
  placement: PlacementDTO | null
  hidden: boolean
  tuning: TuningDTO
  features: Features
  /** Simülasyon bu pencerede koşar. Diğerleri yalnız çizer. */
  host: boolean
  bounds: DeskRect
  origin: { x: number; y: number }
  desktop: DeskRect
  screens: ScreenView[]
}

/** Host'un diğer ekranlara gönderdiği kumaş anı. */
export interface MeshState {
  hidden: boolean
  placement: PlacementDTO | null
  columns: number
  pos: Float32Array | number[]
  edit: boolean
  sprites: SpritePose[]
}

/** Halının üstündeki kedi veya robot. kind 4 robot süpürgedir. */
export interface SpritePose {
  kind: number
  anim: number
  frame: number
  x: number
  y: number
  heading: number
  lifted: boolean
}

export type RugCommand =
  | { type: 'show' }
  | { type: 'reset' }
  | { type: 'stow' }
  | { type: 'pattern'; id: string }
  | { type: 'patterns'; patterns: PatternInfo[]; selected: string }
  | { type: 'tuning'; tuning: TuningDTO; rebuild: boolean }
  | { type: 'features'; features: Features }

export function placementOK(value: unknown): value is PlacementDTO {
  if (!value || typeof value !== 'object') return false
  const v = value as PlacementDTO
  return (
    finite(v.center?.x) &&
    finite(v.center?.y) &&
    finite(v.angle) &&
    finite(v.size?.x) &&
    finite(v.size?.y) &&
    v.size.x > 0 &&
    v.size.y > 0
  )
}

function finite(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n)
}
