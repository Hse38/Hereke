export interface TuningDTO {
  gravity: number
  timeScale: number
  floorFriction: number
  moveRigidity: number
  dragFriction: number
  bend: number
  grabLift: number
  grabFollow: number
  collisionScale: number
  columns: number
  sideThickness: number
  shadowAlpha: number
  cornerRadius: number
}

export interface Knob {
  key: keyof TuningDTO
  min: number
  max: number
  integer?: boolean
}

/** Orijinal Tuning.knobs aralıkları. catLength yok. */
export const knobs: readonly Knob[] = [
  { key: 'gravity', min: 1000, max: 9000 },
  { key: 'timeScale', min: 0.5, max: 2 },
  { key: 'floorFriction', min: 0, max: 0.6 },
  { key: 'moveRigidity', min: 0, max: 1 },
  { key: 'dragFriction', min: 0, max: 0.4 },
  { key: 'bend', min: 0, max: 0.5 },
  { key: 'grabLift', min: 5, max: 150 },
  { key: 'grabFollow', min: 0.03, max: 1 },
  { key: 'collisionScale', min: 0.3, max: 0.8 },
  { key: 'columns', min: 16, max: 56, integer: true },
  { key: 'sideThickness', min: 0, max: 20 },
  { key: 'shadowAlpha', min: 0, max: 0.6 },
  { key: 'cornerRadius', min: 0, max: 80 }
]

export const tuningDefaults: TuningDTO = {
  gravity: 4200,
  timeScale: 1.2,
  floorFriction: 0.18,
  moveRigidity: 0.35,
  dragFriction: 0.34,
  bend: 0.1,
  grabLift: 45,
  grabFollow: 0.2,
  collisionScale: 0.45,
  columns: 32,
  sideThickness: 6,
  shadowAlpha: 0.22,
  cornerRadius: 16
}

export function formatKnob(v: number): string {
  const nearest = Math.round(v)
  if (Math.abs(v - nearest) < 1e-4) return String(nearest)
  return v.toFixed(2)
}

export function sanitizeTuning(input: Partial<TuningDTO> | undefined): TuningDTO {
  const out: TuningDTO = { ...tuningDefaults }
  if (!input) return out
  for (const knob of knobs) {
    const value = input[knob.key]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    let next = Math.min(knob.max, Math.max(knob.min, value))
    if (knob.integer) next = Math.round(next)
    out[knob.key] = next
  }
  return out
}

export function tuningText(tuning: TuningDTO): string {
  return knobs.map((knob) => `${knob.key} = ${formatKnob(tuning[knob.key])}`).join('\n')
}
