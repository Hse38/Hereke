import { roundTiesToEven, type Vec2 } from './vec'

/**
 * Masaüstündeki tümseklerin yükseklik haritası.
 * Her ikon bir kutu ekler; üst üste binenler yükselir, sonra yumuşak bir tepeye bulanır.
 */
export class HeightField {
  readonly origin: Vec2
  readonly cell: number
  readonly w: number
  readonly h: number
  readonly values: Float32Array
  private readonly tmp: Float32Array

  constructor(origin: Vec2, size: Vec2, cell = 8) {
    this.origin = { x: origin.x, y: origin.y }
    this.cell = cell
    this.w = Math.trunc(Math.ceil(size.x / cell)) + 1
    this.h = Math.trunc(Math.ceil(size.y / cell)) + 1
    this.values = new Float32Array(this.w * this.h)
    this.tmp = new Float32Array(this.w * this.h)
  }

  /** Dikdörtgenin içine yükseklik ekler (ikon + dosya adı bloğu). */
  addBox(center: Vec2, size: Vec2, height: number): void {
    const loX = (center.x - size.x / 2 - this.origin.x) / this.cell
    const loY = (center.y - size.y / 2 - this.origin.y) / this.cell
    const hiX = (center.x + size.x / 2 - this.origin.x) / this.cell
    const hiY = (center.y + size.y / 2 - this.origin.y) / this.cell
    const i0 = Math.max(0, Math.trunc(roundTiesToEven(loX)))
    const i1 = Math.min(this.w - 1, Math.trunc(roundTiesToEven(hiX)))
    const j0 = Math.max(0, Math.trunc(roundTiesToEven(loY)))
    const j1 = Math.min(this.h - 1, Math.trunc(roundTiesToEven(hiY)))
    if (i0 > i1 || j0 > j1) return
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) this.values[j * this.w + i] += height
    }
  }

  clamp(maxValue: number): void {
    const v = this.values
    for (let k = 0; k < v.length; k++) v[k] = Math.min(v[k], maxValue)
  }

  /** Ayrılabilir kutu bulanıklığı birkaç kez ≈ gauss. */
  blur(radius: number, passes = 3): void {
    if (radius <= 0) return
    const r = radius
    const w = this.w
    const h = this.h
    const values = this.values
    const tmp = this.tmp
    const denom = 2 * r + 1
    for (let pass = 0; pass < passes; pass++) {
      for (let j = 0; j < h; j++) {
        let acc = 0
        for (let i = -r; i <= r; i++) acc += values[j * w + Math.min(Math.max(i, 0), w - 1)]
        for (let i = 0; i < w; i++) {
          tmp[j * w + i] = acc / denom
          acc += values[j * w + Math.min(i + r + 1, w - 1)] - values[j * w + Math.max(i - r, 0)]
        }
      }
      for (let i = 0; i < w; i++) {
        let acc = 0
        for (let j = -r; j <= r; j++) acc += tmp[Math.min(Math.max(j, 0), h - 1) * w + i]
        for (let j = 0; j < h; j++) {
          values[j * w + i] = acc / denom
          acc += tmp[Math.min(j + r + 1, h - 1) * w + i] - tmp[Math.max(j - r, 0) * w + i]
        }
      }
    }
  }

  get isFlat(): boolean {
    const v = this.values
    for (let k = 0; k < v.length; k++) if (v[k] >= 0.01) return false
    return true
  }

  /** Çift doğrusal örnekleme. Aralık dışı = 0. */
  sample(x: number, y: number): number {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0
    const fx = (x - this.origin.x) / this.cell
    const fy = (y - this.origin.y) / this.cell
    if (fx < 0 || fy < 0) return 0
    const i = Math.trunc(fx)
    const j = Math.trunc(fy)
    if (i >= this.w - 1 || j >= this.h - 1) return 0
    const tx = fx - i
    const ty = fy - j
    const w = this.w
    const a = this.values[j * w + i]
    const b = this.values[j * w + i + 1]
    const c = this.values[(j + 1) * w + i]
    const d = this.values[(j + 1) * w + i + 1]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty
  }

  /**
   * İkon merkezlerinden yükseklik haritası.
   * iconSize Finder ikon boyutudur (nokta). Sim dünyası y-yukarıdır.
   */
  static fromIcons(centers: readonly Vec2[], iconSize: number, origin: Vec2, size: Vec2): HeightField {
    const f = new HeightField(origin, size)
    const box = { x: iconSize * 1.3, y: iconSize * 1.7 }
    const drop = iconSize * 0.3
    for (let n = 0; n < centers.length; n++) {
      const c = centers[n]
      f.addBox({ x: c.x, y: c.y - drop }, box, 10)
    }
    f.clamp(60)
    f.blur(Math.max(1, Math.trunc((iconSize * 0.25) / f.cell)))
    return f
  }
}
