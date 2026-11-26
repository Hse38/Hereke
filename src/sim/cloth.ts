import { HeightField } from './heightField'
import { roundTiesToEven, type Vec2, type Vec3 } from './vec'

/** Halı düzken masadaki duruşu. Koordinatlar sim dünyası: orijin sol alt, y yukarı. z yerden yükseklik. */
export class RugPlacement {
  readonly center: Vec2
  angle: number
  readonly size: Vec2

  constructor(center: Vec2, angle: number, size: Vec2) {
    this.center = { x: center.x, y: center.y }
    this.angle = angle
    this.size = { x: size.x, y: size.y }
  }

  axisX(): Vec2 {
    return { x: Math.cos(this.angle), y: Math.sin(this.angle) }
  }

  axisY(): Vec2 {
    return { x: -Math.sin(this.angle), y: Math.cos(this.angle) }
  }

  /** u,v ∈ [0,1]. (0,0) sol alt köşe. */
  point(u: number, v: number): Vec2 {
    const ax = Math.cos(this.angle)
    const ay = Math.sin(this.angle)
    const bx = -ay
    const by = ax
    return {
      x: this.center.x + ax * ((u - 0.5) * this.size.x) + bx * ((v - 0.5) * this.size.y),
      y: this.center.y + ay * ((u - 0.5) * this.size.x) + by * ((v - 0.5) * this.size.y)
    }
  }

  corners(): Vec2[] {
    return [this.point(0, 0), this.point(1, 0), this.point(1, 1), this.point(0, 1)]
  }
}

export class ClothParams {
  gravity = 4200
  substeps = 6
  /** Her alt adımda hızın kalan oranı. */
  drag = 0.985
  /** Yere yapışıkken her alt adımda yutulan yatay hız oranı. */
  floorFriction = 0.18
  /** Ortadan tutup sürüklerken her alt adımda bütün kumaşı eski şekline çeken oran. */
  moveRigidity = 0.35
  /** Ortadan sürüklerken zemin sürtünmesi. */
  dragFriction = 0.34
  iterations = 3
  /** Hareketi biraz hızlandırır. */
  timeScale = 1.2
  /** İtme topunun yarıçapı = ızgara aralığı × bu. */
  collisionScale = 0.45
  /** İki katman birbirini iterken alt katmanın payı (üst katman 1 kadar geri çekilir). */
  lowerShare = 1
  /** İki katman değdiğinde yutulan yatay bağıl hız oranı (1 = birbirine yapışıp birlikte gider). */
  layerFriction = 0.5
  /** Üst üste iki kumaş katının aralığı. */
  thickness = 5
  stretch = 1.0
  shear = 0.7
  bend = 0.1
  grabLift = 45
  /** Tutulan noktanın her alt adımda hedefe yaklaşma oranı. Küçük = daha ağır. */
  grabFollow = 0.2
  /** Bir alt adımda en fazla bu kadar nokta hareket. Fırlamayı keser. */
  maxStep = 12
}

export interface GrabPin {
  k: number
  offset: Vec3
}

/**
 * Verlet kumaş. Parçacıklar Float32Array içinde x,y,z ardışık.
 * Sıcak döngü yeni nesne üretmez.
 */
export class Cloth {
  readonly nx: number
  readonly ny: number
  readonly pos: Float32Array
  private readonly prev: Float32Array
  /** Swift portunda duruyor; çözücü pin ağırlığını ayrıca kullanır. */
  readonly invMass: Float32Array
  readonly uv: Float32Array
  readonly indices: Uint32Array
  params = new ClothParams()
  restSize: Vec2

  /** Masa yüksekliği (ikonların çıkardığı tümsek). null = düz. */
  floor: HeightField | null = null
  layerCollision = true

  grabbed: number | null = null
  private grabTX = 0
  private grabTY = 0
  private grabTZ = 0
  /** Tutulan küçük bir avuç. Tek nokta ince ipek gibi ışınsal kırışır. */
  readonly grabPatch: GrabPin[] = []
  private readonly pinned: Uint8Array
  private hasPins = false
  private grabLiftNow = 0
  lastMotion = Number.POSITIVE_INFINITY
  /** Art arda birkaç kare yalnızca minik salınım. Yeterince sürerse statik sürtünme sayıp uyut. */
  private calmFrames = 0
  /** 0 = kenar/köşe (kaldır, katla), 1 = orta (yalnızca taşı). */
  grabRigidity = 0

  private cA: Int32Array
  private cB: Int32Array
  private cRest: Float32Array
  private cK: Float32Array
  private constraintCount = 0

  private readonly stepStart: Float32Array
  private cellI: Int32Array
  private cellJ: Int32Array
  private gridStart: Int32Array
  private gridFill: Int32Array
  private gridItems: Int32Array
  private fitCX = 0
  private fitCY = 0
  private fitAngle = 0
  private readonly poseOut: Vec3 = { x: 0, y: 0, z: 0 }

  constructor(placement: RugPlacement, columns = 32) {
    const aspect = placement.size.y / placement.size.x
    this.nx = columns
    this.ny = Math.max(4, Math.trunc(roundTiesToEven((columns - 1) * aspect)) + 1)
    this.restSize = { x: placement.size.x, y: placement.size.y }
    const n = this.nx * this.ny
    this.uv = new Float32Array(n * 2)
    let k = 0
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        this.uv[k * 2] = i / (this.nx - 1)
        this.uv[k * 2 + 1] = j / (this.ny - 1)
        k++
      }
    }
    const quads = (this.nx - 1) * (this.ny - 1)
    this.indices = new Uint32Array(quads * 6)
    let w = 0
    for (let j = 0; j < this.ny - 1; j++) {
      for (let i = 0; i < this.nx - 1; i++) {
        const a = j * this.nx + i
        const b = a + 1
        const c = a + this.nx
        const d = c + 1
        this.indices[w++] = a
        this.indices[w++] = b
        this.indices[w++] = d
        this.indices[w++] = a
        this.indices[w++] = d
        this.indices[w++] = c
      }
    }
    this.pos = new Float32Array(n * 3)
    this.prev = new Float32Array(n * 3)
    this.invMass = new Float32Array(n)
    this.invMass.fill(1)
    this.pinned = new Uint8Array(n)
    this.stepStart = new Float32Array(n * 3)
    const maxC = n * 6
    this.cA = new Int32Array(maxC)
    this.cB = new Int32Array(maxC)
    this.cRest = new Float32Array(maxC)
    this.cK = new Float32Array(maxC)
    this.cellI = new Int32Array(n)
    this.cellJ = new Int32Array(n)
    this.gridItems = new Int32Array(n)
    this.gridStart = new Int32Array(16)
    this.gridFill = new Int32Array(16)
    this.flatten(placement)
  }

  get count(): number {
    return this.nx * this.ny
  }

  index(i: number, j: number): number {
    return j * this.nx + i
  }

  /** Kumaşı hemen verilen duruşa yay. Boyut değiştiyse kısıtlar yeniden kurulur. */
  flatten(p: RugPlacement): void {
    this.restSize = { x: p.size.x, y: p.size.y }
    const pos = this.pos
    const uv = this.uv
    const n = this.count
    for (let k = 0; k < n; k++) {
      const q = p.point(uv[k * 2], uv[k * 2 + 1])
      const i = k * 3
      pos[i] = q.x
      pos[i + 1] = q.y
      pos[i + 2] = this.floorHeight(q.x, q.y)
    }
    this.prev.set(pos)
    this.buildConstraints()
    this.lastMotion = Number.POSITIVE_INFINITY
    this.calmFrames = 0
  }

  private buildConstraints(): void {
    const dx = this.restSize.x / (this.nx - 1)
    const dy = this.restSize.y / (this.ny - 1)
    const diag = Math.hypot(dx, dy)
    let n = 0
    const add = (i0: number, j0: number, i1: number, j1: number, rest: number, k: number) => {
      if (i1 < 0 || i1 >= this.nx || j1 < 0 || j1 >= this.ny) return
      this.cA[n] = this.index(i0, j0)
      this.cB[n] = this.index(i1, j1)
      this.cRest[n] = rest
      this.cK[n] = k
      n++
    }
    const stretch = this.params.stretch
    const shear = this.params.shear
    const bend = this.params.bend
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        add(i, j, i + 1, j, dx, stretch)
        add(i, j, i, j + 1, dy, stretch)
        add(i, j, i + 1, j + 1, diag, shear)
        add(i, j, i - 1, j + 1, diag, shear)
        add(i, j, i + 2, j, dx * 2, bend)
        add(i, j, i, j + 2, dy * 2, bend)
      }
    }
    this.constraintCount = n
  }

  private floorHeight(x: number, y: number): number {
    return this.floor ? this.floor.sample(x, y) : 0
  }

  /**
   * (x,y)'ye en yakın, en üstteki noktayı tut.
   * Yakında varsa en yüksek (görünen) nokta; yoksa en yakın.
   */
  grab(q: Vec2): void {
    const reach = (this.restSize.x / (this.nx - 1)) * 0.8
    let best = -1
    let bestZ = Number.NEGATIVE_INFINITY
    let nearest = -1
    let nearestD = Number.POSITIVE_INFINITY
    const pos = this.pos
    const n = this.count
    for (let k = 0; k < n; k++) {
      const d = Math.hypot(pos[k * 3] - q.x, pos[k * 3 + 1] - q.y)
      if (d < nearestD) {
        nearestD = d
        nearest = k
      }
      if (d < reach && pos[k * 3 + 2] > bestZ) {
        bestZ = pos[k * 3 + 2]
        best = k
      }
    }
    if (best < 0) best = nearest
    if (best < 0) return
    this.grabbed = best
    this.calmFrames = 0
    const u = this.uv[best * 2]
    const v = this.uv[best * 2 + 1]
    const edge = Math.min(u, 1 - u, v, 1 - v)
    const e = Math.min(Math.max((edge - 0.08) / 0.17, 0), 1)
    this.grabRigidity = e * e * (3 - 2 * e)
    const spacing = this.restSize.x / (this.nx - 1)
    const cx = pos[best * 3]
    const cy = pos[best * 3 + 1]
    const cz = pos[best * 3 + 2]
    const bi = best % this.nx
    const bj = Math.trunc(best / this.nx)
    this.grabPatch.length = 0
    this.pinned.fill(0)
    this.hasPins = true
    const limit = Math.max(spacing * 1.1, 30)
    const rad = this.collisionRadius
    for (let j = Math.max(0, bj - 2); j <= Math.min(this.ny - 1, bj + 2); j++) {
      for (let i = Math.max(0, bi - 2); i <= Math.min(this.nx - 1, bi + 2); i++) {
        const k = this.index(i, j)
        const ox = pos[k * 3] - cx
        const oy = pos[k * 3 + 1] - cy
        const oz = pos[k * 3 + 2] - cz
        if (Math.hypot(ox, oy) <= limit && Math.abs(oz) < rad) {
          this.grabPatch.push({ k, offset: { x: ox, y: oy, z: oz } })
          this.pinned[k] = 1
        }
      }
    }
    this.grabLiftNow = cz
    this.grabTX = cx
    this.grabTY = cy
    this.grabTZ = cz
  }

  moveGrab(q: Vec2): void {
    this.grabTX = q.x
    this.grabTY = q.y
  }

  release(): void {
    this.grabbed = null
    this.grabPatch.length = 0
    this.hasPins = false
    this.pinned.fill(0)
    const pos = this.pos
    const prev = this.prev
    for (let i = 0; i < pos.length; i++) prev[i] = pos[i] - (pos[i] - prev[i]) * 0.4
  }

  /** Tutuş parametrelerini değiştir. Kısıt sertliği kurulurken yazıldığı için yeniden kurulur. */
  setParams(p: ClothParams): void {
    this.params = p
    this.buildConstraints()
    this.wake()
  }

  /** Dış koşul değişti (örneğin masa tümseği). Simülasyonu yeniden uyandır. */
  wake(): void {
    this.lastMotion = Number.POSITIVE_INFINITY
    this.calmFrames = 0
  }

  step(dt: number): void {
    const nsub = this.params.substeps
    const h = (dt * this.params.timeScale) / nsub
    if (this.grabbed !== null) {
      this.grabLiftNow += (this.params.grabLift - this.grabLiftNow) * Math.min(1, dt * 10)
      let under = this.floorHeight(this.grabTX, this.grabTY)
      const reach = this.collisionRadius * 2
      const pos = this.pos
      const hasPins = this.hasPins
      const pinned = this.pinned
      for (let k = 0; k < this.count; k++) {
        if (hasPins && pinned[k]) continue
        const dx = pos[k * 3] - this.grabTX
        const dy = pos[k * 3 + 1] - this.grabTY
        if (Math.hypot(dx, dy) < reach) under = Math.max(under, pos[k * 3 + 2] + reach)
      }
      this.grabTZ = Math.max(this.floorHeight(this.grabTX, this.grabTY) + this.grabLiftNow, under)
    }
    this.stepStart.set(this.pos)
    for (let s = 0; s < nsub; s++) {
      this.integrate(h)
      const iters = this.params.iterations
      for (let it = 0; it < iters; it++) this.solveConstraints()
      if (this.grabbed !== null && this.grabRigidity > 0) {
        this.shapeMatch(this.params.moveRigidity * this.grabRigidity)
      }
      if (this.layerCollision) this.collideSelf()
      this.collideFloor()
    }
    let m = 0
    const pos = this.pos
    const start = this.stepStart
    for (let k = 0; k < this.count; k++) {
      const i = k * 3
      const len = Math.hypot(pos[i] - start[i], pos[i + 1] - start[i + 1], pos[i + 2] - start[i + 2])
      if (len > m) m = len
    }
    if (this.grabbed === null) this.straighten()
    this.lastMotion = m
    this.calmFrames = m < 0.6 && this.grabbed === null ? this.calmFrames + 1 : 0
  }

  /** Tutulmuyorsa, hâlâ dönüyorsa veya henüz düzelmediyse simülasyon sürer. */
  get isSettled(): boolean {
    return this.grabbed === null && Math.abs(this.tilt()) < 0.003 && (this.lastMotion < 0.02 || this.calmFrames > 40)
  }

  /** Halının bütün olarak döndüğü açı (radyan). Katlanan köşe az etkiler. */
  tilt(): number {
    this.rigidFit()
    return this.fitAngle
  }

  /** Şimdiki şeklin düz şekle en iyi katı oturuşu (xy merkez, dönme açısı). 2B Kabsch. */
  private rigidFit(): void {
    const pos = this.pos
    const n = this.count
    let cx = 0
    let cy = 0
    for (let k = 0; k < n; k++) {
      cx += pos[k * 3]
      cy += pos[k * 3 + 1]
    }
    cx /= n
    cy /= n
    let sc = 0
    let cc = 0
    const sx = this.restSize.x
    const sy = this.restSize.y
    const uv = this.uv
    for (let k = 0; k < n; k++) {
      const rx = (uv[k * 2] - 0.5) * sx
      const ry = (uv[k * 2 + 1] - 0.5) * sy
      const qx = pos[k * 3] - cx
      const qy = pos[k * 3 + 1] - cy
      cc += rx * qx + ry * qy
      sc += rx * qy - ry * qx
    }
    this.fitCX = cx
    this.fitCY = cy
    this.fitAngle = Math.atan2(sc, cc)
  }

  /** Şekil eşleme: her noktanın xy'sini katı gövdenin gideceği yere çek. Ortadan sürüklerken kırışmasın. */
  private shapeMatch(alpha: number): void {
    this.rigidFit()
    const c = this.fitCX
    const cy = this.fitCY
    const a = this.fitAngle
    const cs = Math.cos(a)
    const sn = Math.sin(a)
    const pos = this.pos
    const hasPins = this.hasPins
    const pinned = this.pinned
    const sx = this.restSize.x
    const sy = this.restSize.y
    const uv = this.uv
    for (let k = 0; k < this.count; k++) {
      if (hasPins && pinned[k]) continue
      const rx = (uv[k * 2] - 0.5) * sx
      const ry = (uv[k * 2 + 1] - 0.5) * sy
      const gx = c + (rx * cs - ry * sn)
      const gy = cy + (rx * sn + ry * cs)
      const i = k * 3
      pos[i] += (gx - pos[i]) * alpha
      pos[i + 1] += (gy - pos[i + 1]) * alpha
      const f = this.floorHeight(gx, gy)
      if (pos[i + 2] > f) pos[i + 2] += (f - pos[i + 2]) * alpha * 0.5
    }
  }

  /** Bırakınca bütün kumaş (katlı köşeyle birlikte) her karede biraz düzelir. */
  private straighten(): void {
    const a = this.tilt()
    if (Math.abs(a) < 0.003) return
    const step = -a * 0.15
    const pos = this.pos
    const prev = this.prev
    const n = this.count
    let cx = 0
    let cy = 0
    for (let k = 0; k < n; k++) {
      cx += pos[k * 3]
      cy += pos[k * 3 + 1]
    }
    cx /= n
    cy /= n
    const cs = Math.cos(step)
    const sn = Math.sin(step)
    for (let k = 0; k < n; k++) {
      const i = k * 3
      const dx = pos[i] - cx
      const dy = pos[i + 1] - cy
      pos[i] = cx + dx * cs - dy * sn
      pos[i + 1] = cy + dx * sn + dy * cs
      const pdx = prev[i] - cx
      const pdy = prev[i + 1] - cy
      prev[i] = cx + pdx * cs - pdy * sn
      prev[i + 1] = cy + pdx * sn + pdy * cs
    }
  }

  private integrate(h: number): void {
    const gStep = this.params.gravity * h * h
    const pos = this.pos
    const prev = this.prev
    const follow = this.params.grabFollow
    const patch = this.grabPatch
    for (let p = 0; p < patch.length; p++) {
      const pin = patch[p]
      const i = pin.k * 3
      const px = pos[i]
      const py = pos[i + 1]
      const pz = pos[i + 2]
      const tx = this.grabTX + pin.offset.x
      const ty = this.grabTY + pin.offset.y
      const tz = this.grabTZ + pin.offset.z
      prev[i] = px
      prev[i + 1] = py
      prev[i + 2] = pz
      pos[i] = px + (tx - px) * follow
      pos[i + 1] = py + (ty - py) * follow
      pos[i + 2] = pz + (tz - pz) * follow
    }
    const hasPins = this.hasPins
    const pinned = this.pinned
    const drag = this.params.drag
    const maxStep = this.params.maxStep
    for (let k = 0; k < this.count; k++) {
      if (hasPins && pinned[k]) continue
      const i = k * 3
      const px = pos[i]
      const py = pos[i + 1]
      const pz = pos[i + 2]
      let vx = (px - prev[i]) * drag
      let vy = (py - prev[i + 1]) * drag
      let vz = (pz - prev[i + 2]) * drag
      vz -= gStep
      const speed = Math.hypot(vx, vy, vz)
      if (speed > maxStep) {
        const s = maxStep / speed
        vx *= s
        vy *= s
        vz *= s
      }
      prev[i] = px
      prev[i + 1] = py
      prev[i + 2] = pz
      pos[i] = px + vx
      pos[i + 1] = py + vy
      pos[i + 2] = pz + vz
    }
  }

  private solveConstraints(): void {
    const pos = this.pos
    const hasPins = this.hasPins
    const pinned = this.pinned
    const cA = this.cA
    const cB = this.cB
    const cRest = this.cRest
    const cK = this.cK
    const n = this.constraintCount
    for (let ci = 0; ci < n; ci++) {
      const a = cA[ci]
      const b = cB[ci]
      const wa = hasPins && pinned[a] ? 0 : 1
      const wb = hasPins && pinned[b] ? 0 : 1
      const w = wa + wb
      if (w === 0) continue
      const ia = a * 3
      const ib = b * 3
      const dx = pos[ib] - pos[ia]
      const dy = pos[ib + 1] - pos[ia + 1]
      const dz = pos[ib + 2] - pos[ia + 2]
      const len = Math.hypot(dx, dy, dz)
      if (len < 1e-6) continue
      const s = ((len - cRest[ci]) / len) * cK[ci] / w
      const cx = dx * s
      const cy = dy * s
      const cz = dz * s
      pos[ia] += cx * wa
      pos[ia + 1] += cy * wa
      pos[ia + 2] += cz * wa
      pos[ib] -= cx * wb
      pos[ib + 1] -= cy * wb
      pos[ib + 2] -= cz * wb
    }
  }

  private collideFloor(): void {
    const mu =
      this.grabbed === null
        ? this.params.floorFriction
        : this.params.floorFriction + (this.params.dragFriction - this.params.floorFriction) * this.grabRigidity
    const pos = this.pos
    const prev = this.prev
    const hasPins = this.hasPins
    const pinned = this.pinned
    for (let k = 0; k < this.count; k++) {
      if (hasPins && pinned[k]) continue
      const i = k * 3
      const f = this.floorHeight(pos[i], pos[i + 1])
      if (pos[i + 2] <= f) {
        pos[i + 2] = f
        if (prev[i + 2] < f) prev[i + 2] = f
        const vx = pos[i] - prev[i]
        const vy = pos[i + 1] - prev[i + 1]
        prev[i] += vx * mu
        prev[i + 1] += vy * mu
      }
    }
  }

  get collisionRadius(): number {
    return Math.max(this.params.thickness, (this.restSize.x / (this.nx - 1)) * this.params.collisionScale)
  }

  /**
   * Kumaş kendi üstüne binince birbirini iter.
   * Komşu olmayan iki nokta 2r'den yakınsa ayrılır.
   * Üst katman daha çok, alt katman daha az geri çekilir; alt katman yere yapışık olduğu için yana kaçmasın.
   */
  private collideSelf(): void {
    const r = this.collisionRadius
    const cell = 2 * r
    const nx = this.nx
    const n = this.count
    const pos = this.pos
    const prev = this.prev
    let loX = Number.POSITIVE_INFINITY
    let loY = Number.POSITIVE_INFINITY
    for (let k = 0; k < n; k++) {
      const x = pos[k * 3]
      const y = pos[k * 3 + 1]
      if (x < loX) loX = x
      if (y < loY) loY = y
    }
    const ix = this.cellI
    const iy = this.cellJ
    let maxI = 0
    let maxJ = 0
    for (let k = 0; k < n; k++) {
      const i = Math.trunc((pos[k * 3] - loX) / cell)
      const j = Math.trunc((pos[k * 3 + 1] - loY) / cell)
      ix[k] = i
      iy[k] = j
      if (i > maxI) maxI = i
      if (j > maxJ) maxJ = j
    }
    const gw = maxI + 1
    const gh = maxJ + 1
    const cells = gw * gh
    if (this.gridStart.length < cells + 1) {
      this.gridStart = new Int32Array(cells + 1)
      this.gridFill = new Int32Array(cells + 1)
    }
    const start = this.gridStart
    start.fill(0, 0, cells + 1)
    for (let k = 0; k < n; k++) start[iy[k] * gw + ix[k] + 1] += 1
    for (let c = 1; c <= cells; c++) start[c] += start[c - 1]
    const items = this.gridItems
    const fill = this.gridFill
    fill.set(start.subarray(0, cells + 1))
    for (let k = 0; k < n; k++) {
      const c = iy[k] * gw + ix[k]
      items[fill[c]] = k
      fill[c] += 1
    }
    const minD = 2 * r
    const hasPins = this.hasPins
    const pinned = this.pinned
    const lowerShare = this.params.lowerShare
    const friction = this.params.layerFriction * 0.5
    for (let k = 0; k < n; k++) {
      const ci = ix[k]
      const cj = iy[k]
      const ki = k % nx
      const kj = Math.trunc(k / nx)
      const j0 = Math.max(0, cj - 1)
      const j1 = Math.min(gh - 1, cj + 1)
      const i0 = Math.max(0, ci - 1)
      const i1 = Math.min(gw - 1, ci + 1)
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const c = j * gw + i
          for (let e = start[c]; e < start[c + 1]; e++) {
            const o = items[e]
            if (o <= k) continue
            if (Math.abs((o % nx) - ki) <= 2 && Math.abs(Math.trunc(o / nx) - kj) <= 2) continue
            const ia = k * 3
            const ib = o * 3
            const dx = pos[ib] - pos[ia]
            const dy = pos[ib + 1] - pos[ia + 1]
            const dz = pos[ib + 2] - pos[ia + 2]
            const len = Math.hypot(dx, dy, dz)
            if (len >= minD || len < 1e-5) continue
            const kLower = pos[ia + 2] < pos[ib + 2]
            const wk = hasPins && pinned[k] ? 0 : kLower ? lowerShare : 1
            const wo = hasPins && pinned[o] ? 0 : kLower ? 1 : lowerShare
            if (wk + wo === 0) continue
            const s = (minD - len) / len / (wk + wo)
            pos[ia] -= dx * s * wk
            pos[ia + 1] -= dy * s * wk
            pos[ia + 2] -= dz * s * wk
            pos[ib] += dx * s * wo
            pos[ib + 1] += dy * s * wo
            pos[ib + 2] += dz * s * wo
            if (wk === 0 || wo === 0) continue
            const vkx = pos[ia] - prev[ia]
            const vky = pos[ia + 1] - prev[ia + 1]
            const vox = pos[ib] - prev[ib]
            const voy = pos[ib + 1] - prev[ib + 1]
            const relx = (vox - vkx) * friction
            const rely = (voy - vky) * friction
            prev[ia] -= relx * wk
            prev[ia + 1] -= rely * wk
            prev[ib] += relx * wo
            prev[ib + 1] += rely * wo
          }
        }
      }
    }
  }

  static heightOnTriangle(
    qx: number,
    qy: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    margin = 0
  ): number | null {
    const v0x = bx - ax
    const v0y = by - ay
    const v1x = cx - ax
    const v1y = cy - ay
    const v2x = qx - ax
    const v2y = qy - ay
    const den = v0x * v1y - v1x * v0y
    if (Math.abs(den) < 1e-6) return null
    const s = (v2x * v1y - v1x * v2y) / den
    const tt = (v0x * v2y - v2x * v0y) / den
    if (s < -margin || tt < -margin || s + tt > 1 + margin) return null
    return az + s * (bz - az) + tt * (cz - az)
  }

  /** Bu uv'nin üstünde başka bir katman var mı. Kedi kapanmışsa dışarı çıkar. */
  isCovered(q: Vec2): boolean {
    const fx = Math.min(Math.max(q.x, 0), 1) * (this.nx - 1)
    const fy = Math.min(Math.max(q.y, 0), 1) * (this.ny - 1)
    const i = Math.min(Math.trunc(fx), this.nx - 2)
    const j = Math.min(Math.trunc(fy), this.ny - 2)
    const tx = fx - i
    const ty = fy - j
    const pos = this.pos
    const at = (ii: number, jj: number, comp: number) => pos[this.index(ii, jj) * 3 + comp]
    const ax = at(i, j, 0)
    const ay = at(i, j, 1)
    const az = at(i, j, 2)
    const bx = at(i + 1, j, 0)
    const by = at(i + 1, j, 1)
    const bz = at(i + 1, j, 2)
    const cx = at(i, j + 1, 0)
    const cy = at(i, j + 1, 1)
    const cz = at(i, j + 1, 2)
    const dx = at(i + 1, j + 1, 0)
    const dy = at(i + 1, j + 1, 1)
    const dz = at(i + 1, j + 1, 2)
    const px = (ax * (1 - tx) + bx * tx) * (1 - ty) + (cx * (1 - tx) + dx * tx) * ty
    const py = (ay * (1 - tx) + by * tx) * (1 - ty) + (cy * (1 - tx) + dy * tx) * ty
    const pz = (az * (1 - tx) + bz * tx) * (1 - ty) + (cz * (1 - tx) + dz * tx) * ty
    const spacing = this.restSize.x / (this.nx - 1)
    const thick = this.params.thickness
    for (let k = 0; k < this.count; k++) {
      if (pos[k * 3 + 2] <= pz + thick) continue
      const ki = k % this.nx
      const kj = Math.trunc(k / this.nx)
      if (Math.abs(ki - i) <= 2 && Math.abs(kj - j) <= 2) continue
      if (Math.hypot(pos[k * 3] - px, pos[k * 3 + 1] - py) < spacing * 0.8) return true
    }
    return false
  }

  /** Fizik çalıştırmadan pozu doğrudan yaz (animasyon). */
  pose(f: (u: number, v: number, out: Vec3) => void): void {
    const pos = this.pos
    const uv = this.uv
    const out = this.poseOut
    for (let k = 0; k < this.count; k++) {
      f(uv[k * 2], uv[k * 2 + 1], out)
      const i = k * 3
      pos[i] = out.x
      pos[i + 1] = out.y
      pos[i + 2] = out.z
    }
    this.prev.set(pos)
  }

  normals(out?: Float32Array): Float32Array {
    const n = this.count
    const dst = out && out.length >= n * 3 ? out : new Float32Array(n * 3)
    const pos = this.pos
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        const l = this.index(Math.max(i - 1, 0), j)
        const r = this.index(Math.min(i + 1, this.nx - 1), j)
        const d = this.index(i, Math.max(j - 1, 0))
        const u = this.index(i, Math.min(j + 1, this.ny - 1))
        const rx = pos[r * 3] - pos[l * 3]
        const ry = pos[r * 3 + 1] - pos[l * 3 + 1]
        const rz = pos[r * 3 + 2] - pos[l * 3 + 2]
        const ux = pos[u * 3] - pos[d * 3]
        const uy = pos[u * 3 + 1] - pos[d * 3 + 1]
        const uz = pos[u * 3 + 2] - pos[d * 3 + 2]
        const nxv = ry * uz - rz * uy
        const nyv = rz * ux - rx * uz
        const nzv = rx * uy - ry * ux
        const len = Math.hypot(nxv, nyv, nzv)
        const o = this.index(i, j) * 3
        if (len > 0) {
          dst[o] = nxv / len
          dst[o + 1] = nyv / len
          dst[o + 2] = nzv / len
        } else {
          dst[o] = 0
          dst[o + 1] = 0
          dst[o + 2] = 0
        }
      }
    }
    return dst
  }

  /** Saat yönünün tersine dış halka. Tıklama sınırı için. */
  outline(): Float32Array {
    const count = 2 * (this.nx + this.ny) - 4
    const out = new Float32Array(count * 3)
    const pos = this.pos
    let w = 0
    const push = (k: number) => {
      out[w++] = pos[k * 3]
      out[w++] = pos[k * 3 + 1]
      out[w++] = pos[k * 3 + 2]
    }
    for (let i = 0; i < this.nx; i++) push(this.index(i, 0))
    for (let j = 1; j < this.ny; j++) push(this.index(this.nx - 1, j))
    for (let i = this.nx - 2; i >= 0; i--) push(this.index(i, this.ny - 1))
    for (let j = this.ny - 2; j >= 1; j--) push(this.index(0, j))
    return out
  }

  /** Şimdiki kumaştan düz bir duruş çıkar (kayıt ve düzenleme modu). */
  fittedPlacement(): RugPlacement {
    const pos = this.pos
    const n = this.count
    let cx = 0
    let cy = 0
    for (let k = 0; k < n; k++) {
      cx += pos[k * 3]
      cy += pos[k * 3 + 1]
    }
    cx /= n
    cy /= n
    let ax = 0
    let ay = 0
    for (let j = 0; j < this.ny; j++) {
      const a = this.index(0, j)
      const b = this.index(this.nx - 1, j)
      ax += pos[b * 3] - pos[a * 3]
      ay += pos[b * 3 + 1] - pos[a * 3 + 1]
    }
    return new RugPlacement({ x: cx, y: cy }, Math.atan2(ay, ax), { x: this.restSize.x, y: this.restSize.y })
  }
}
