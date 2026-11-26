import { Cloth } from './cloth'
import type { Vec3 } from './vec'

/**
 * Fizik kaba ızgarada koşar. Ekran, o ızgaradan Catmull-Rom ile üretilmiş ince ağdır;
 * kat ve tümsek köşeleri kırık çizgi gibi görünmesin.
 */
export class RenderMesh {
  readonly nx: number
  readonly ny: number
  readonly pos: Float32Array
  readonly normals: Float32Array
  readonly uv: Float32Array
  readonly indices: Uint32Array
  /** Kenar duvarı üçgenleri, açılmış. sideCount kadar köşe, xyz ardışık. */
  sidePos: Float32Array = new Float32Array(0)
  sideNrm: Float32Array = new Float32Array(0)
  sideUv: Float32Array = new Float32Array(0)
  sideCount = 0
  /** Üstten bakınca kenarın verdiği kalınlık. Simülasyondaki z kumaşın altıdır; çizilen üst yüz buna göre yükselir. */
  thickness = 6
  cornerRadius = 16

  private readonly factor: number
  private restW: number
  private restH: number
  private readonly wts: Float32Array
  private readonly ring: number[] = []
  private samplesPos = new Float32Array(0)
  private samplesNrm = new Float32Array(0)
  private readonly sp: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly sn: Vec3 = { x: 0, y: 0, z: 1 }

  constructor(cloth: Cloth, factor = 4) {
    this.factor = factor
    this.nx = (cloth.nx - 1) * factor + 1
    this.ny = (cloth.ny - 1) * factor + 1
    const n = this.nx * this.ny
    this.uv = new Float32Array(n * 2)
    let k = 0
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        this.uv[k++] = i / (this.nx - 1)
        this.uv[k++] = j / (this.ny - 1)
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
    this.restW = cloth.restSize.x
    this.restH = cloth.restSize.y
    this.pos = new Float32Array(n * 3)
    this.normals = new Float32Array(n * 3)
    for (let i = 2; i < this.normals.length; i += 3) this.normals[i] = 1
    this.wts = new Float32Array(factor * 4)
    for (let i = 0; i < factor; i++) RenderMesh.weights(i / factor, this.wts, i * 4)
    this.update(cloth)
  }

  private static weights(t: number, out: Float32Array, offset: number): void {
    const t2 = t * t
    const t3 = t2 * t
    out[offset] = -0.5 * t3 + t2 - 0.5 * t
    out[offset + 1] = 1.5 * t3 - 2.5 * t2 + 1
    out[offset + 2] = -1.5 * t3 + 2 * t2 + 0.5 * t
    out[offset + 3] = 0.5 * t3 - 0.5 * t2
  }

  update(cloth: Cloth): void {
    this.restW = cloth.restSize.x
    this.restH = cloth.restSize.y
    const cx = cloth.nx
    const cy = cloth.ny
    const f = this.factor
    const P = cloth.pos
    const wts = this.wts
    const pos = this.pos
    const floor = cloth.floor
    const wx = [0, 0, 0, 0]
    const wy = [0, 0, 0, 0]
    for (let j = 0; j < this.ny; j++) {
      const gj = Math.min(Math.trunc(j / f), cy - 2)
      const fj = j - gj * f
      if (j === this.ny - 1) {
        wy[0] = 0
        wy[1] = 0
        wy[2] = 1
        wy[3] = 0
      } else {
        wy[0] = wts[fj * 4]
        wy[1] = wts[fj * 4 + 1]
        wy[2] = wts[fj * 4 + 2]
        wy[3] = wts[fj * 4 + 3]
      }
      for (let i = 0; i < this.nx; i++) {
        const gi = Math.min(Math.trunc(i / f), cx - 2)
        const fi = i - gi * f
        if (i === this.nx - 1) {
          wx[0] = 0
          wx[1] = 0
          wx[2] = 1
          wx[3] = 0
        } else {
          wx[0] = wts[fi * 4]
          wx[1] = wts[fi * 4 + 1]
          wx[2] = wts[fi * 4 + 2]
          wx[3] = wts[fi * 4 + 3]
        }
        let px = 0
        let py = 0
        let pz = 0
        for (let b = 0; b < 4; b++) {
          const jj = Math.min(Math.max(gj - 1 + b, 0), cy - 1)
          let rx = 0
          let ry = 0
          let rz = 0
          for (let a = 0; a < 4; a++) {
            const ii = Math.min(Math.max(gi - 1 + a, 0), cx - 1)
            const pi = (jj * cx + ii) * 3
            const w = wx[a]
            rx += P[pi] * w
            ry += P[pi + 1] * w
            rz += P[pi + 2] * w
          }
          px += rx * wy[b]
          py += ry * wy[b]
          pz += rz * wy[b]
        }
        if (floor) pz = Math.max(pz, floor.sample(px, py))
        pz = Math.max(pz, 0) + this.thickness
        const o = (j * this.nx + i) * 3
        pos[o] = px
        pos[o + 1] = py
        pos[o + 2] = pz
      }
    }
    const normals = this.normals
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        const l = (j * this.nx + Math.max(i - 1, 0)) * 3
        const r = (j * this.nx + Math.min(i + 1, this.nx - 1)) * 3
        const d = (Math.max(j - 1, 0) * this.nx + i) * 3
        const u = (Math.min(j + 1, this.ny - 1) * this.nx + i) * 3
        const rx = pos[r] - pos[l]
        const ry = pos[r + 1] - pos[l + 1]
        const rz = pos[r + 2] - pos[l + 2]
        const ux = pos[u] - pos[d]
        const uy = pos[u + 1] - pos[d + 1]
        const uz = pos[u + 2] - pos[d + 2]
        const crx = ry * uz - rz * uy
        const cry = rz * ux - rx * uz
        const crz = rx * uy - ry * ux
        const len = Math.hypot(crx, cry, crz)
        const o = (j * this.nx + i) * 3
        if (len > 1e-6) {
          normals[o] = crx / len
          normals[o + 1] = cry / len
          normals[o + 2] = crz / len
        } else {
          normals[o] = 0
          normals[o + 1] = 0
          normals[o + 2] = 1
        }
      }
    }
    this.buildSide(cloth)
  }

  /** İnce ağda uv ile çift doğrusal konum ve normal. */
  sample(u: number, v: number): { pos: Vec3; nrm: Vec3 } {
    const pos = { x: 0, y: 0, z: 0 }
    const nrm = { x: 0, y: 0, z: 1 }
    this.sampleInto(u, v, pos, nrm)
    return { pos, nrm }
  }

  private sampleInto(u: number, v: number, posOut: Vec3, nrmOut: Vec3): void {
    const fx = Math.min(Math.max(u, 0), 1) * (this.nx - 1)
    const fy = Math.min(Math.max(v, 0), 1) * (this.ny - 1)
    const i = Math.min(Math.trunc(fx), this.nx - 2)
    const j = Math.min(Math.trunc(fy), this.ny - 2)
    const tx = fx - i
    const ty = fy - j
    const k = j * this.nx + i
    const lerp = (arr: Float32Array, comp: number) => {
      const v00 = arr[k * 3 + comp]
      const v10 = arr[(k + 1) * 3 + comp]
      const v01 = arr[(k + this.nx) * 3 + comp]
      const v11 = arr[(k + this.nx + 1) * 3 + comp]
      return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty
    }
    posOut.x = lerp(this.pos, 0)
    posOut.y = lerp(this.pos, 1)
    posOut.z = lerp(this.pos, 2)
    const nx = lerp(this.normals, 0)
    const ny = lerp(this.normals, 1)
    const nz = lerp(this.normals, 2)
    const len = Math.hypot(nx, ny, nz)
    if (len > 1e-6) {
      nrmOut.x = nx / len
      nrmOut.y = ny / len
      nrmOut.z = nz / len
    } else {
      nrmOut.x = 0
      nrmOut.y = 0
      nrmOut.z = 1
    }
  }

  /** Yuvarlak köşeli dış çerçeve, nokta uzayında, saat yönünün tersine. Sol alt yayın bittiği yerden başlar. */
  private roundedRing(): void {
    const w = this.restW
    const h = this.restH
    const r = Math.min(this.cornerRadius, Math.min(w, h) * 0.5)
    const step = Math.max(w / (this.nx - 1), 2)
    const pts = this.ring
    pts.length = 0
    const line = (ax: number, ay: number, bx: number, by: number) => {
      const n = Math.max(1, Math.trunc(Math.hypot(bx - ax, by - ay) / step))
      for (let s = 0; s < n; s++) {
        const t = s / n
        pts.push(ax + (bx - ax) * t, ay + (by - ay) * t)
      }
    }
    const arc = (cx: number, cy: number, a0: number) => {
      const n = Math.max(1, Math.trunc((r * Math.PI) / 2 / step))
      for (let s = 0; s < n; s++) {
        const a = a0 + (Math.PI / 2) * (s / n)
        pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
      }
    }
    line(r, 0, w - r, 0)
    arc(w - r, r, -Math.PI / 2)
    line(w, r, w, h - r)
    arc(w - r, h - r, 0)
    line(w - r, h, r, h)
    arc(r, h - r, Math.PI / 2)
    line(0, h - r, 0, r)
    arc(r, r, Math.PI)
  }

  /** Yuvarlak çerçeveden thickness kadar aşağı bir yan duvar. Çerçeve saat yönünün tersine; teğet × normal dışarı bakar. */
  private buildSide(cloth: Cloth): void {
    this.roundedRing()
    const pts = this.ring
    const n = pts.length / 2
    const w = this.restW
    const h = this.restH
    if (this.samplesPos.length < n * 3) {
      this.samplesPos = new Float32Array(n * 3)
      this.samplesNrm = new Float32Array(n * 3)
    }
    const sp = this.samplesPos
    const sn = this.samplesNrm
    for (let a = 0; a < n; a++) {
      this.sampleInto(pts[a * 2] / w, pts[a * 2 + 1] / h, this.sp, this.sn)
      sp[a * 3] = this.sp.x
      sp[a * 3 + 1] = this.sp.y
      sp[a * 3 + 2] = this.sp.z
      sn[a * 3] = this.sn.x
      sn[a * 3 + 1] = this.sn.y
      sn[a * 3 + 2] = this.sn.z
    }
    const vertCount = n * 6
    if (this.sidePos.length < vertCount * 3) {
      this.sidePos = new Float32Array(vertCount * 3)
      this.sideNrm = new Float32Array(vertCount * 3)
      this.sideUv = new Float32Array(vertCount * 2)
    }
    const floor = cloth.floor
    const thickness = this.thickness
    let o = 0
    const push = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, u: number, v: number) => {
      this.sidePos[o * 3] = px
      this.sidePos[o * 3 + 1] = py
      this.sidePos[o * 3 + 2] = pz
      this.sideNrm[o * 3] = nx
      this.sideNrm[o * 3 + 1] = ny
      this.sideNrm[o * 3 + 2] = nz
      this.sideUv[o * 2] = u
      this.sideUv[o * 2 + 1] = v
      o++
    }
    for (let a = 0; a < n; a++) {
      const b = (a + 1) % n
      const prev = (a + n - 1) % n
      const tx = sp[b * 3] - sp[prev * 3]
      const ty = sp[b * 3 + 1] - sp[prev * 3 + 1]
      const tz = sp[b * 3 + 2] - sp[prev * 3 + 2]
      const nx = sn[a * 3]
      const ny = sn[a * 3 + 1]
      const nz = sn[a * 3 + 2]
      const crx = ty * nz - tz * ny
      const cry = tz * nx - tx * nz
      const crz = tx * ny - ty * nx
      const len = Math.hypot(crx, cry, crz)
      const ox = len > 1e-6 ? crx / len : 1
      const oy = len > 1e-6 ? cry / len : 0
      const oz = len > 1e-6 ? crz / len : 0
      const topx = sp[a * 3]
      const topy = sp[a * 3 + 1]
      const topz = sp[a * 3 + 2]
      const botx = topx - nx * thickness
      const boty = topy - ny * thickness
      let botz = topz - nz * thickness
      const floorZ = floor ? floor.sample(botx, boty) : 0
      botz = Math.max(botz, floorZ, 0)
      const ua = pts[a * 2] / w
      const va = pts[a * 2 + 1] / h
      const ub = pts[b * 2] / w
      const vb = pts[b * 2 + 1] / h
      const nbx = sn[b * 3]
      const nby = sn[b * 3 + 1]
      const nbz = sn[b * 3 + 2]
      const tbx = sp[((b + 1) % n) * 3] - sp[((b + n - 1) % n) * 3]
      const tby = sp[((b + 1) % n) * 3 + 1] - sp[((b + n - 1) % n) * 3 + 1]
      const tbz = sp[((b + 1) % n) * 3 + 2] - sp[((b + n - 1) % n) * 3 + 2]
      const c2x = tby * nbz - tbz * nby
      const c2y = tbz * nbx - tbx * nbz
      const c2z = tbx * nby - tby * nbx
      const len2 = Math.hypot(c2x, c2y, c2z)
      const obx = len2 > 1e-6 ? c2x / len2 : 1
      const oby = len2 > 1e-6 ? c2y / len2 : 0
      const obz = len2 > 1e-6 ? c2z / len2 : 0
      const topbx = sp[b * 3]
      const topby = sp[b * 3 + 1]
      const topbz = sp[b * 3 + 2]
      const botbx = topbx - nbx * thickness
      const botby = topby - nby * thickness
      let botbz = topbz - nbz * thickness
      const floorBZ = floor ? floor.sample(botbx, botby) : 0
      botbz = Math.max(botbz, floorBZ, 0)
      push(topx, topy, topz, ox, oy, oz, ua, va)
      push(botx, boty, botz, ox, oy, oz, ua, va)
      push(botbx, botby, botbz, obx, oby, obz, ub, vb)
      push(topx, topy, topz, ox, oy, oz, ua, va)
      push(botbx, botby, botbz, obx, oby, obz, ub, vb)
      push(topbx, topby, topbz, obx, oby, obz, ub, vb)
    }
    this.sideCount = o
  }
}
