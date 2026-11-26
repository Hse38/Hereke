import { describe, expect, it } from 'vitest'
import { Cloth, RugPlacement } from '../cloth'
import { FoldAnimation } from '../foldAnimation'

const place = new RugPlacement({ x: 800, y: 500 }, 0, { x: 600, y: 400 })

function maxAbsZ(c: Cloth): number {
  let m = 0
  const p = c.pos
  for (let i = 2; i < p.length; i += 3) m = Math.max(m, Math.abs(p[i]))
  return m
}

describe('ek kabul testleri', () => {
  it('düz halı 3 saniye sonra oturur', () => {
    const c = new Cloth(place)
    for (let i = 0; i < 180; i++) c.step(1 / 60)
    expect(c.isSettled).toBe(true)
  })

  it('köşeden tut, biraz çek, bırak; halı yere oturur', () => {
    const c = new Cloth(place)
    const corner = place.point(1, 1)
    const inward = place.point(0.85, 0.85)
    c.grab(corner)
    for (let f = 0; f < 20; f++) {
      const t = f / 19
      c.moveGrab({
        x: corner.x + (inward.x - corner.x) * t,
        y: corner.y + (inward.y - corner.y) * t
      })
      c.step(1 / 60)
    }
    c.release()
    for (let i = 0; i < 240 && !c.isSettled; i++) c.step(1 / 60)
    expect(c.isSettled).toBe(true)
    expect(maxAbsZ(c)).toBeLessThan(1)
  })

  it('katlanma 0 ve 1 uçlarında düzdür', () => {
    const f = new FoldAnimation(place)
    const samples = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 0.3, y: 0.7 }
    ]
    for (const uv of samples) {
      const p0 = f.position(uv.x, uv.y, 0)
      const q = place.point(uv.x, uv.y)
      expect(Math.hypot(p0.x - q.x, p0.y - q.y)).toBeLessThan(0.01)
      expect(Math.abs(p0.z)).toBeLessThanOrEqual(0.01)
    }
    const ends = samples.map((uv) => f.position(uv.x, uv.y, 1))
    for (let i = 1; i < ends.length; i++) {
      expect(Math.hypot(ends[i].x - ends[0].x, ends[i].y - ends[0].y)).toBeLessThan(0.5)
      expect(Math.abs(ends[i].z - ends[0].z)).toBeLessThanOrEqual(0.01)
    }
  })
})
