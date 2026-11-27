export interface Features {
  bumps: boolean
  cats: boolean
  /** 0 kedi yok. Kediler anahtarı bu sayıdan gelir. */
  catCount: number
  robot: boolean
}

export const catCountMax = 8

export const featureDefaults: Features = { bumps: true, cats: true, catCount: 4, robot: true }

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function catCountOf(input: Partial<Features> | undefined): number {
  const raw = input?.catCount
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.min(catCountMax, Math.max(0, Math.round(raw)))
  if (input?.cats === false) return 0
  return featureDefaults.catCount
}

export function sanitizeFeatures(input: Partial<Features> | undefined): Features {
  const catCount = catCountOf(input)
  return {
    bumps: flag(input?.bumps, featureDefaults.bumps),
    cats: catCount > 0,
    catCount,
    robot: flag(input?.robot, featureDefaults.robot)
  }
}
