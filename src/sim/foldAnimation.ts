import type { Vec3 } from './vec'
import { RugPlacement } from './cloth'

/**
 * Toplama / açma katlanma animasyonu.
 * Sağ yarı sol yarının üstüne yay çizerek katlanır, sonra üst yarı aşağı katlanır,
 * paket yükselip küçülerek kaybolur.
 * progress 0 = düz, 1 = toplanmış. Açmak için tersten oynatılır. Saf fonksiyon, Cloth.pose için.
 */
export class FoldAnimation {
  placement: RugPlacement
  /** Kat izinin yarıçapı (nokta). Büyükse kenar daha yuvarlak ve kalın. */
  crease = 10
  /** Masaüstü tümseği. Aynı yere yığılan her katman aynı miktarda yükselir, tümsek delinmez. */
  floor: ((x: number, y: number) => number) | null = null

  static readonly fold1: readonly [number, number] = [0, 0.4]
  static readonly fold2: readonly [number, number] = [0.45, 0.8]
  static readonly away: readonly [number, number] = [0.82, 1]

  constructor(placement: RugPlacement) {
    this.placement = placement
  }

  static ease(x: number): number {
    const c = Math.min(Math.max(x, 0), 1)
    return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2
  }

  static phase(p: number, range: readonly [number, number]): number {
    return FoldAnimation.ease((p - range[0]) / (range[1] - range[0]))
  }

  /**
   * Yay boyunca katla. s = kat izine uzaklık (> 0 ise katlanır), h = noktanın eski yüksekliği.
   * Yayın merkezi (0, c). Bu katmanın yarıçapı = c - h; dış katman büyük, iç katman küçük yay çizer, birbirini delmez.
   */
  static bend(s: number, h: number, angle: number, c: number): { s: number; h: number } {
    if (!(s > 0) || !(angle > 0)) return { s, h }
    const rho = Math.max(c - h, 0.5)
    const arc = s / rho
    if (arc <= angle) return { s: rho * Math.sin(arc), h: c - rho * Math.cos(arc) }
    const rest = s - angle * rho
    return {
      s: rho * Math.sin(angle) + rest * Math.cos(angle),
      h: c - rho * Math.cos(angle) + rest * Math.sin(angle)
    }
  }

  /** Düz halıdaki uv noktasının bu progress'teki yeri. z yerden yükseklik. */
  positionInto(u: number, v: number, progress: number, out: Vec3): Vec3 {
    const size = this.placement.size
    let x = (u - 0.5) * size.x
    let y = (v - 0.5) * size.y
    let z = 0
    const a1 = FoldAnimation.phase(progress, FoldAnimation.fold1) * Math.PI
    if (x > 0) {
      const b = FoldAnimation.bend(x, 0, a1, this.crease)
      x = b.s
      z = b.h
    }
    const a2 = FoldAnimation.phase(progress, FoldAnimation.fold2) * Math.PI
    if (y > 0) {
      const b = FoldAnimation.bend(y, z, a2, this.crease * 3)
      y = b.s
      z = b.h
    }
    const t = FoldAnimation.phase(progress, FoldAnimation.away)
    const anchorX = -size.x / 4
    const anchorY = -size.y / 4
    const spin = t * 0.35
    let qx = x - anchorX
    let qy = y - anchorY
    const cs = Math.cos(spin)
    const sn = Math.sin(spin)
    const rx = qx * cs - qy * sn
    const ry = qx * sn + qy * cs
    qx = rx * (1 - t) + anchorX
    qy = ry * (1 - t) + anchorY
    z = z * (1 - t) + 60 * Math.sin(t * Math.PI * 0.9)
    const angle = this.placement.angle
    const ax = Math.cos(angle)
    const ay = Math.sin(angle)
    const bx = -ay
    const by = ax
    const center = this.placement.center
    out.x = center.x + ax * qx + bx * qy
    out.y = center.y + ay * qx + by * qy
    out.z = z + (this.floor ? this.floor(out.x, out.y) : 0)
    return out
  }

  position(u: number, v: number, progress: number): Vec3 {
    return this.positionInto(u, v, progress, { x: 0, y: 0, z: 0 })
  }
}
