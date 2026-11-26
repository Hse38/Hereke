import { describe, expect, it } from 'vitest'
import { Cloth, RugPlacement } from '../cloth'
import { FoldAnimation } from '../foldAnimation'
import { HeightField } from '../heightField'
import { RenderMesh } from '../renderMesh'
import type { Vec2 } from '../vec'

const place = new RugPlacement({ x: 800, y: 500 }, 0, { x: 600, y: 400 })

function finite(buf: Float32Array, n = buf.length): boolean {
  for (let i = 0; i < n; i++) if (!Number.isFinite(buf[i])) return false
  return true
}

describe('FoldAnimation', () => {
  it('başta düz, sonda tek noktada', () => {
    const f = new FoldAnimation(place)
    for (const uv of [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 0.7, y: 0.3 }
    ]) {
      const p0 = f.position(uv.x, uv.y, 0)
      const q = place.point(uv.x, uv.y)
      expect(Math.hypot(p0.x - q.x, p0.y - q.y)).toBeLessThan(0.01)
      expect(Math.abs(p0.z)).toBeLessThanOrEqual(0.01)
    }
    const a = f.position(0, 0, 1)
    const b = f.position(1, 1, 1)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.5)
  })

  it('iki kat da bitince katmanlar birbirini delmez', () => {
    const f = new FoldAnimation(place)
    const p = FoldAnimation.away[0]
    const q = { x: 0.15, y: 0.15 }
    const uvs = [
      q,
      { x: 1 - q.x, y: q.y },
      { x: q.x, y: 1 - q.y },
      { x: 1 - q.x, y: 1 - q.y }
    ]
    const layers = uvs.map((uv) => f.position(uv.x, uv.y, p))
    const quarter = place.point(0.25, 0.25)
    for (const l of layers) expect(Math.hypot(l.x - quarter.x, l.y - quarter.y)).toBeLessThan(160)
    const zs = layers.map((l) => l.z).sort((a, b) => a - b)
    for (let i = 1; i < zs.length; i++) expect(zs[i] - zs[i - 1]).toBeGreaterThan(3)
  })

  it('ilk kat boyunca süreklidir', () => {
    const f = new FoldAnimation(place)
    for (const p of [0.1, 0.2, 0.3]) {
      let maxJump = 0
      for (let i = 0; i < 100; i++) {
        const a = f.position(i / 100, 0.8, p)
        const b = f.position((i + 1) / 100, 0.8, p)
        maxJump = Math.max(maxJump, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))
      }
      expect(maxJump).toBeLessThan(6.5)
    }
  })
})

describe('tümsek üstünde katlanma', () => {
  it('sonlu kalır', () => {
    const c = new Cloth(place)
    const floor = HeightField.fromIcons(
      [place.point(0.3, 0.4), place.point(0.7, 0.6)],
      64,
      { x: 0, y: 0 },
      { x: 1600, y: 1000 }
    )
    c.floor = floor
    const anim = new FoldAnimation(place)
    anim.floor = (x, y) => floor.sample(x, y)
    const mesh = new RenderMesh(c)
    for (const p of [0, 0.3, 0.6, 0.9, 0.99, 1]) {
      c.pose((u, v, out) => {
        anim.positionInto(u, v, p, out)
      })
      mesh.update(c)
      expect(finite(mesh.pos)).toBe(true)
      expect(finite(mesh.sidePos, mesh.sideCount * 3)).toBe(true)
      expect(finite(mesh.sideNrm, mesh.sideCount * 3)).toBe(true)
    }
  })

  it('katman sırası tümsekte de aynı kalır', () => {
    const floor = HeightField.fromIcons([place.point(0.2, 0.2)], 64, { x: 0, y: 0 }, { x: 1600, y: 1000 })
    const flat = new FoldAnimation(place)
    const bumpy = new FoldAnimation(place)
    bumpy.floor = (x, y) => floor.sample(x, y)
    const p = FoldAnimation.away[0]
    const q = { x: 0.15, y: 0.15 }
    const uvs: Vec2[] = [
      q,
      { x: 1 - q.x, y: q.y },
      { x: q.x, y: 1 - q.y },
      { x: 1 - q.x, y: 1 - q.y }
    ]
    const order = (anim: FoldAnimation) => {
      const zs = uvs.map((uv) => anim.position(uv.x, uv.y, p).z)
      return uvs.map((_, i) => i).sort((a, b) => zs[a] - zs[b])
    }
    expect(order(bumpy)).toEqual(order(flat))
  })
})
