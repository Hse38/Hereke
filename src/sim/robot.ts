import { SplitMix } from './cat'
import { remainder, type Vec2 } from './vec'

export interface RobotPose {
  pos: Vec2
  heading: number
  lifted: boolean
}

/** Halının üstünde dolaşan robot süpürge. Konum kedilerle aynı: halı merkezi orijin. */
export class Robot {
  static readonly diameter = 120
  pos: Vec2
  heading: number
  lifted = false
  private mode: 'drive' | 'turn' | 'held' = 'drive'
  private left = 1.2
  private turnDir = 1
  private readonly rng: SplitMix

  constructor(pos: Vec2, heading: number, seed: bigint) {
    this.pos = { x: pos.x, y: pos.y }
    this.heading = heading
    this.rng = new SplitMix(seed)
  }

  get pose(): RobotPose {
    return { pos: this.pos, heading: this.heading, lifted: this.lifted }
  }

  pickUp(): void {
    this.lifted = true
    this.mode = 'held'
  }

  carry(to: Vec2): void {
    this.pos = { x: to.x, y: to.y }
  }

  drop(): void {
    this.lifted = false
    this.mode = 'drive'
    this.left = 0.4
  }

  update(dt: number, rugSize: Vec2, spotOK: (p: Vec2) => boolean = () => true): void {
    if (this.mode === 'held') return
    const margin = Robot.diameter * 0.45
    const halfX = Math.max(rugSize.x / 2 - margin, 1)
    const halfY = Math.max(rugSize.y / 2 - margin, 1)
    this.pos.x = Math.min(halfX, Math.max(-halfX, this.pos.x))
    this.pos.y = Math.min(halfY, Math.max(-halfY, this.pos.y))
    if (!spotOK(this.pos)) {
      this.mode = 'turn'
      this.left = 0.55
      this.turnDir = this.rng.float(0, 1) < 0.5 ? -1 : 1
    }
    if (this.mode === 'turn') {
      this.heading = remainder(this.heading + this.turnDir * 2.4 * dt, Math.PI * 2)
      this.left -= dt
      if (this.left <= 0) {
        this.mode = 'drive'
        this.left = this.rng.float(0.6, 1.6)
      }
      return
    }
    const step = 78 * dt
    const nx = this.pos.x + Math.cos(this.heading) * step
    const ny = this.pos.y + Math.sin(this.heading) * step
    if (Math.abs(nx) > halfX || Math.abs(ny) > halfY || !spotOK({ x: nx, y: ny })) {
      this.mode = 'turn'
      this.turnDir = this.rng.float(0, 1) < 0.5 ? -1 : 1
      this.left = this.rng.float(0.35, 0.9)
      return
    }
    this.pos.x = nx
    this.pos.y = ny
    this.left -= dt
    if (this.left > 0) return
    if (this.rng.float(0, 1) < 0.35) {
      this.mode = 'turn'
      this.turnDir = this.rng.float(0, 1) < 0.5 ? -1 : 1
      this.left = this.rng.float(0.2, 0.55)
      return
    }
    this.left = this.rng.float(0.8, 2.2)
  }
}
