import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { sanitizeFeatures, type Features } from '../shared/features'
import { placementOK, type PlacementDTO } from '../shared/state'
import { sanitizeTuning, type TuningDTO } from '../shared/tuning'
import { defaultPattern, isBuiltinPattern } from './patterns'

/** A: Progman owner. B: ikonların hemen üstüne z-sırası. */
export type DesktopStrategy = 'A' | 'B'

interface Persisted {
  desktopStrategy?: DesktopStrategy
  placement?: PlacementDTO | null
  pattern?: string
  hidden?: boolean
  tuning?: TuningDTO
  features?: Features
}

let data: Persisted = { desktopStrategy: 'A', pattern: defaultPattern, hidden: false }
let file = ''

function save(): void {
  if (!file) return
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(data, null, 2))
}

export function loadStore(): void {
  file = join(app.getPath('userData'), 'settings.json')
  try {
    data = JSON.parse(readFileSync(file, 'utf8')) as Persisted
  } catch {
    data = {}
  }
  if (data.desktopStrategy !== 'A' && data.desktopStrategy !== 'B') data.desktopStrategy = 'A'
  const previousPattern = data.pattern
  if (typeof data.pattern !== 'string' || !data.pattern) data.pattern = defaultPattern
  else if (!data.pattern.startsWith('local:') && !isBuiltinPattern(data.pattern)) data.pattern = defaultPattern
  if (data.pattern !== previousPattern) save()
  if (data.hidden !== true) data.hidden = false
  if (data.placement != null && !placementOK(data.placement)) data.placement = null
  data.tuning = sanitizeTuning(data.tuning)
  data.features = sanitizeFeatures(data.features)
}

export function desktopStrategy(): DesktopStrategy {
  return data.desktopStrategy === 'B' ? 'B' : 'A'
}

export function setDesktopStrategy(strategy: DesktopStrategy): void {
  data.desktopStrategy = strategy
  save()
}

export function patternId(): string {
  return data.pattern || defaultPattern
}

export function setPatternId(id: string): void {
  data.pattern = id
  save()
}

export function rugHidden(): boolean {
  return data.hidden === true
}

export function setRugHidden(hidden: boolean): void {
  data.hidden = hidden
  save()
}

export function savedPlacement(): PlacementDTO | null {
  return data.placement && placementOK(data.placement) ? data.placement : null
}

export function setSavedPlacement(placement: PlacementDTO): void {
  if (!placementOK(placement)) return
  data.placement = placement
  save()
}

export function tuning(): TuningDTO {
  return sanitizeTuning(data.tuning)
}

export function setTuning(next: TuningDTO): void {
  data.tuning = sanitizeTuning(next)
  save()
}

export function features(): Features {
  return sanitizeFeatures(data.features)
}

export function setFeatures(next: Features): void {
  data.features = sanitizeFeatures(next)
  save()
}
