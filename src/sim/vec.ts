/** Vec2 / Vec3. Sıcak döngü `out` parametresine yazar; verilmezse yeni nesne döner. */

export interface Vec2 {
  x: number
  y: number
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

export function vec2(x = 0, y = 0): Vec2 {
  return { x, y }
}

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z }
}

function isVec3(v: Vec2 | Vec3): v is Vec3 {
  return 'z' in v
}

export function add(a: Vec2, b: Vec2, out?: Vec2): Vec2
export function add(a: Vec3, b: Vec3, out?: Vec3): Vec3
export function add(a: Vec2 | Vec3, b: Vec2 | Vec3, out?: Vec2 | Vec3): Vec2 | Vec3 {
  const o = out ?? (isVec3(a) ? { x: 0, y: 0, z: 0 } : { x: 0, y: 0 })
  o.x = a.x + b.x
  o.y = a.y + b.y
  if (isVec3(a) && isVec3(b) && isVec3(o)) o.z = a.z + b.z
  return o
}

export function sub(a: Vec2, b: Vec2, out?: Vec2): Vec2
export function sub(a: Vec3, b: Vec3, out?: Vec3): Vec3
export function sub(a: Vec2 | Vec3, b: Vec2 | Vec3, out?: Vec2 | Vec3): Vec2 | Vec3 {
  const o = out ?? (isVec3(a) ? { x: 0, y: 0, z: 0 } : { x: 0, y: 0 })
  o.x = a.x - b.x
  o.y = a.y - b.y
  if (isVec3(a) && isVec3(b) && isVec3(o)) o.z = a.z - b.z
  return o
}

export function scale(a: Vec2, s: number, out?: Vec2): Vec2
export function scale(a: Vec3, s: number, out?: Vec3): Vec3
export function scale(a: Vec2 | Vec3, s: number, out?: Vec2 | Vec3): Vec2 | Vec3 {
  const o = out ?? (isVec3(a) ? { x: 0, y: 0, z: 0 } : { x: 0, y: 0 })
  o.x = a.x * s
  o.y = a.y * s
  if (isVec3(a) && isVec3(o)) o.z = a.z * s
  return o
}

export function dot(a: Vec2, b: Vec2): number
export function dot(a: Vec3, b: Vec3): number
export function dot(a: Vec2 | Vec3, b: Vec2 | Vec3): number {
  const d = a.x * b.x + a.y * b.y
  if (isVec3(a) && isVec3(b)) return d + a.z * b.z
  return d
}

/** a × b. 2B için skaler (ax*by - ay*bx), 3B için vektör. */
export function cross(a: Vec2, b: Vec2): number
export function cross(a: Vec3, b: Vec3, out?: Vec3): Vec3
export function cross(a: Vec2 | Vec3, b: Vec2 | Vec3, out?: Vec3): number | Vec3 {
  if (!isVec3(a) || !isVec3(b)) return a.x * b.y - a.y * b.x
  const o = out ?? { x: 0, y: 0, z: 0 }
  o.x = a.y * b.z - a.z * b.y
  o.y = a.z * b.x - a.x * b.z
  o.z = a.x * b.y - a.y * b.x
  return o
}

export function length(a: Vec2 | Vec3): number {
  if (isVec3(a)) return Math.hypot(a.x, a.y, a.z)
  return Math.hypot(a.x, a.y)
}

export function normalize(a: Vec2, out?: Vec2): Vec2
export function normalize(a: Vec3, out?: Vec3): Vec3
export function normalize(a: Vec2 | Vec3, out?: Vec2 | Vec3): Vec2 | Vec3 {
  const len = length(a)
  const o = out ?? (isVec3(a) ? { x: 0, y: 0, z: 0 } : { x: 0, y: 0 })
  if (len === 0) {
    o.x = 0
    o.y = 0
    if (isVec3(o)) o.z = 0
    return o
  }
  o.x = a.x / len
  o.y = a.y / len
  if (isVec3(a) && isVec3(o)) o.z = a.z / len
  return o
}

export function min(a: Vec2, b: Vec2, out?: Vec2): Vec2
export function min(a: Vec3, b: Vec3, out?: Vec3): Vec3
export function min(a: Vec2 | Vec3, b: Vec2 | Vec3, out?: Vec2 | Vec3): Vec2 | Vec3 {
  const o = out ?? (isVec3(a) ? { x: 0, y: 0, z: 0 } : { x: 0, y: 0 })
  o.x = Math.min(a.x, b.x)
  o.y = Math.min(a.y, b.y)
  if (isVec3(a) && isVec3(b) && isVec3(o)) o.z = Math.min(a.z, b.z)
  return o
}

export function max(a: Vec2, b: Vec2, out?: Vec2): Vec2
export function max(a: Vec3, b: Vec3, out?: Vec3): Vec3
export function max(a: Vec2 | Vec3, b: Vec2 | Vec3, out?: Vec2 | Vec3): Vec2 | Vec3 {
  const o = out ?? (isVec3(a) ? { x: 0, y: 0, z: 0 } : { x: 0, y: 0 })
  o.x = Math.max(a.x, b.x)
  o.y = Math.max(a.y, b.y)
  if (isVec3(a) && isVec3(b) && isVec3(o)) o.z = Math.max(a.z, b.z)
  return o
}

export function distance(a: Vec2 | Vec3, b: Vec2 | Vec3): number {
  if (isVec3(a) && isVec3(b)) return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Swift `Float.rounded()` varsayılanı: eşitlikte en yakın çift tam sayı. */
export function roundTiesToEven(x: number): number {
  if (!Number.isFinite(x)) return x
  const sign = x < 0 ? -1 : 1
  const ax = Math.abs(x)
  const fl = Math.floor(ax)
  const frac = ax - fl
  let r: number
  if (frac > 0.5) r = fl + 1
  else if (frac < 0.5) r = fl
  else r = fl % 2 === 0 ? fl : fl + 1
  return sign * r
}

/** Swift `remainder` — IEEE 754, bölüm eşitlikte en yakın çifte yuvarlanır. */
export function remainder(x: number, y: number): number {
  if (y === 0 || !Number.isFinite(x) || !Number.isFinite(y)) return NaN
  return x - roundTiesToEven(x / y) * y
}
