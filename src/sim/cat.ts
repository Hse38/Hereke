import { remainder, type Vec2 } from './vec'

/** Swift SplitMix. Testler aynı tohumla aynı yolu izler. */
export class SplitMix {
  private s: bigint

  constructor(seed: bigint) {
    this.s = (seed + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn
  }

  next(): bigint {
    this.s = (this.s + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn
    let z = this.s
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn
    return (z ^ (z >> 31n)) & 0xffffffffffffffffn
  }

  float(lo: number, hi: number): number {
    return lo + (hi - lo) * (Number(this.next() >> 40n) / (1 << 24))
  }
}

export type CatAnim = 'walk' | 'belly' | 'scratch' | 'lookup'

export interface CatPose {
  anim: CatAnim
  frame: number
  pos: Vec2
  heading: number
  lifted: boolean
}

type CatState =
  | { kind: 'walk'; target: Vec2 }
  | { kind: 'idle'; left: number }
  | { kind: 'scratch'; left: number }
  | { kind: 'bellyIn'; t: number }
  | { kind: 'bellyLoop'; left: number }
  | { kind: 'bellyOut'; t: number }
  | { kind: 'lookIn'; t: number }
  | { kind: 'lookLoop'; left: number }
  | { kind: 'lookOut'; t: number }
  | { kind: 'held' }
  | { kind: 'hop'; target: Vec2 }

/**
 * Halının üstünde yaşayan kedi. Konum halının yerel koordinatı:
 * merkez orijin, x halının eni boyunca.
 */
export class Cat {
  static readonly frames = 16
  static readonly edgeMargin = 0.15

  length: number
  speed = 42
  strideFrames = 8
  pos: Vec2
  heading: number
  private state: CatState
  private walkPhase = 0
  private loopClock = 0
  private readonly rng: SplitMix

  constructor(pos: Vec2, heading: number, length: number, seed: bigint) {
    this.pos = { x: pos.x, y: pos.y }
    this.heading = heading
    this.length = length
    this.rng = new SplitMix(seed)
    this.state = { kind: 'idle', left: 0.5 + Number(seed % 5n) * 0.4 }
  }

  get pose(): CatPose {
    const pos = this.pos
    const heading = this.heading
    const state = this.state
    if (state.kind === 'walk' || state.kind === 'hop') {
      return { anim: 'walk', frame: Math.trunc(this.walkPhase) % Cat.frames, pos, heading, lifted: false }
    }
    if (state.kind === 'idle') return { anim: 'walk', frame: 0, pos, heading, lifted: false }
    if (state.kind === 'scratch') {
      return { anim: 'scratch', frame: Math.trunc(this.loopClock * 10) % Cat.frames, pos, heading, lifted: false }
    }
    if (state.kind === 'bellyIn') {
      return { anim: 'belly', frame: Math.min(7, Math.trunc(state.t * 8)), pos, heading, lifted: false }
    }
    if (state.kind === 'bellyLoop') {
      return { anim: 'belly', frame: 8 + (Math.trunc(this.loopClock * 8) % 8), pos, heading, lifted: false }
    }
    if (state.kind === 'bellyOut') {
      return { anim: 'belly', frame: Math.max(0, 7 - Math.trunc(state.t * 8)), pos, heading, lifted: false }
    }
    if (state.kind === 'lookIn') {
      return { anim: 'lookup', frame: Math.min(7, Math.trunc(state.t * 8)), pos, heading, lifted: false }
    }
    if (state.kind === 'lookLoop') {
      return { anim: 'lookup', frame: 8 + (Math.trunc(this.loopClock * 6) % 8), pos, heading, lifted: false }
    }
    if (state.kind === 'lookOut') {
      return { anim: 'lookup', frame: Math.max(0, 7 - Math.trunc(state.t * 8)), pos, heading, lifted: false }
    }
    return { anim: 'lookup', frame: 12, pos, heading, lifted: true }
  }

  pickUp(): void {
    this.state = { kind: 'held' }
  }

  carry(to: Vec2): void {
    this.pos = { x: to.x, y: to.y }
  }

  drop(): void {
    this.state = { kind: 'idle', left: this.rng.float(0.6, 1.4) }
  }

  get isHeld(): boolean {
    return this.state.kind === 'held'
  }

  update(dt: number, rugSize: Vec2, others: readonly Vec2[], spotOK: (p: Vec2) => boolean = () => true): void {
    if (this.state.kind === 'held') return
    const margin = this.length * Cat.edgeMargin
    const halfX = Math.max(rugSize.x / 2 - margin, 0)
    const halfY = Math.max(rugSize.y / 2 - margin, 0)
    this.pos.x = Math.min(halfX, Math.max(-halfX, this.pos.x))
    this.pos.y = Math.min(halfY, Math.max(-halfY, this.pos.y))
    this.loopClock += dt
    if (this.state.kind !== 'hop' && !spotOK(this.pos)) {
      const safe = this.nearestOK(rugSize, spotOK)
      if (safe) this.state = { kind: 'hop', target: safe }
    }
    const state = this.state
    if (state.kind === 'hop') {
      const dx = state.target.x - this.pos.x
      const dy = state.target.y - this.pos.y
      const dist = Math.hypot(dx, dy)
      if (dist < 4 || !spotOK(state.target)) {
        this.state = { kind: 'idle', left: this.rng.float(0.4, 1) }
        return
      }
      this.heading = Math.atan2(dy, dx)
      const step = Math.min(dist, this.speed * 3.5 * dt)
      this.pos.x += (dx / dist) * step
      this.pos.y += (dy / dist) * step
      this.walkPhase += (step / (this.length * 0.9)) * this.strideFrames
      return
    }
    if (state.kind === 'walk') {
      const dx = state.target.x - this.pos.x
      const dy = state.target.y - this.pos.y
      const dist = Math.hypot(dx, dy)
      if (dist < 4) {
        this.pickNext(rugSize, others, spotOK)
        return
      }
      const want = Math.atan2(dy, dx)
      let turn = remainder(want - this.heading, Math.PI * 2)
      turn = Math.max(-3 * dt, Math.min(3 * dt, turn))
      this.heading = remainder(this.heading + turn, Math.PI * 2)
      const step = Math.min(dist, this.speed * dt * Math.max(0.3, Math.cos(want - this.heading)))
      this.pos.x += Math.cos(this.heading) * step
      this.pos.y += Math.sin(this.heading) * step
      this.walkPhase += (step / (this.length * 0.9)) * this.strideFrames
      return
    }
    if (state.kind === 'idle') {
      this.state = state.left - dt <= 0 ? { kind: 'idle', left: 0 } : { kind: 'idle', left: state.left - dt }
      if (state.left - dt <= 0) this.pickNext(rugSize, others, spotOK)
      return
    }
    if (state.kind === 'scratch') {
      if (state.left - dt <= 0) this.pickNext(rugSize, others, spotOK)
      else this.state = { kind: 'scratch', left: state.left - dt }
      return
    }
    if (state.kind === 'bellyIn') {
      this.state = state.t + dt >= 1 ? { kind: 'bellyLoop', left: this.rng.float(3, 6) } : { kind: 'bellyIn', t: state.t + dt }
      this.loopClock = 0
      return
    }
    if (state.kind === 'bellyLoop') {
      this.state = state.left - dt <= 0 ? { kind: 'bellyOut', t: 0 } : { kind: 'bellyLoop', left: state.left - dt }
      return
    }
    if (state.kind === 'bellyOut') {
      if (state.t + dt >= 1) this.state = { kind: 'idle', left: this.rng.float(0.5, 1.5) }
      else this.state = { kind: 'bellyOut', t: state.t + dt }
      return
    }
    if (state.kind === 'lookIn') {
      this.state =
        state.t + dt / 1.2 >= 1 ? { kind: 'lookLoop', left: this.rng.float(3, 6) } : { kind: 'lookIn', t: state.t + dt / 1.2 }
      this.loopClock = 0
      return
    }
    if (state.kind === 'lookLoop') {
      this.state = state.left - dt <= 0 ? { kind: 'lookOut', t: 0 } : { kind: 'lookLoop', left: state.left - dt }
      return
    }
    if (state.kind === 'lookOut') {
      if (state.t + dt / 0.7 >= 1) this.pickNext(rugSize, others, spotOK)
      else this.state = { kind: 'lookOut', t: state.t + dt / 0.7 }
    }
  }

  private nearestOK(rugSize: Vec2, spotOK: (p: Vec2) => boolean): Vec2 | null {
    const margin = this.length * Cat.edgeMargin
    const halfX = Math.max(rugSize.x / 2 - margin, 1)
    const halfY = Math.max(rugSize.y / 2 - margin, 1)
    for (let ring = 1; ring <= 8; ring++) {
      const r = ring * this.length * 0.5
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + ring * 0.4
        const t = {
          x: Math.min(halfX, Math.max(-halfX, this.pos.x + Math.cos(a) * r)),
          y: Math.min(halfY, Math.max(-halfY, this.pos.y + Math.sin(a) * r))
        }
        if (spotOK(t)) return t
      }
    }
    return null
  }

  private pickNext(rugSize: Vec2, others: readonly Vec2[], spotOK: (p: Vec2) => boolean): void {
    this.loopClock = 0
    const roll = this.rng.float(0, 1)
    if (roll < 0.45) {
      const margin = this.length * Cat.edgeMargin
      const halfX = Math.max(rugSize.x / 2 - margin, 1)
      const halfY = Math.max(rugSize.y / 2 - margin, 1)
      let best = this.pos
      let bestScore = -Infinity
      for (let n = 0; n < 10; n++) {
        const t = { x: this.rng.float(-halfX, halfX), y: this.rng.float(-halfY, halfY) }
        if (!spotOK(t)) continue
        let near = 1e9
        for (const other of others) near = Math.min(near, Math.hypot(other.x - t.x, other.y - t.y))
        const score = Math.min(near, this.length * 2) + Math.min(Math.hypot(t.x - this.pos.x, t.y - this.pos.y), this.length * 3) * 0.3
        if (score > bestScore) {
          bestScore = score
          best = t
        }
      }
      this.state = { kind: 'walk', target: best }
      return
    }
    if (roll < 0.6) {
      this.state = { kind: 'scratch', left: this.rng.float(2.5, 4.5) }
      return
    }
    if (roll < 0.75) {
      this.state = { kind: 'bellyIn', t: 0 }
      return
    }
    if (roll < 0.9) {
      this.state = { kind: 'lookIn', t: 0 }
      return
    }
    this.state = { kind: 'idle', left: this.rng.float(1, 3) }
  }
}
