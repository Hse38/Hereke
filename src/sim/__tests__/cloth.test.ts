import { describe, expect, it } from 'vitest'
import { Cloth, RugPlacement } from '../cloth'
import { HeightField } from '../heightField'
import type { Vec2 } from '../vec'

const place = new RugPlacement({ x: 800, y: 500 }, 0, { x: 600, y: 400 })

function run(c: Cloth, seconds: number): void {
  const n = Math.trunc(seconds * 60)
  for (let i = 0; i < n && !c.isSettled; i++) c.step(1 / 60)
}

function maxZ(c: Cloth): number {
  let m = Number.NEGATIVE_INFINITY
  const p = c.pos
  for (let i = 2; i < p.length; i += 3) if (p[i] > m) m = p[i]
  return m
}

function maxAbsZ(c: Cloth): number {
  let m = 0
  const p = c.pos
  for (let i = 2; i < p.length; i += 3) m = Math.max(m, Math.abs(p[i]))
  return m
}

function xyz(c: Cloth, k: number): Vec2 & { z: number } {
  return { x: c.pos[k * 3], y: c.pos[k * 3 + 1], z: c.pos[k * 3 + 2] }
}

function zNear(c: Cloth, q: Vec2): number {
  let best = Number.POSITIVE_INFINITY
  let bestZ = 0
  const p = c.pos
  for (let k = 0; k < c.count; k++) {
    const d = Math.hypot(p[k * 3] - q.x, p[k * 3 + 1] - q.y)
    if (d < best) {
      best = d
      bestZ = p[k * 3 + 2]
    }
  }
  return bestZ
}

function drag(c: Cloth, from: Vec2, to: Vec2): void {
  for (let f = 0; f < 60; f++) {
    const t = f / 59
    c.moveGrab({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })
    c.step(1 / 60)
  }
}

describe('Cloth', () => {
  it('düz halı yerinde kalır', () => {
    const c = new Cloth(place)
    run(c, 1)
    expect(c.isSettled).toBe(true)
    const fit = c.fittedPlacement()
    expect(Math.hypot(fit.center.x - place.center.x, fit.center.y - place.center.y)).toBeLessThan(1)
    expect(maxAbsZ(c)).toBeLessThan(0.5)
  })

  it('ikon yığını tümsek yapar', () => {
    const c = new Cloth(place)
    const icons = [{ x: 800, y: 520 }, { x: 650, y: 520 }, { x: 650, y: 520 }, { x: 650, y: 520 }, { x: 650, y: 520 }]
    c.floor = HeightField.fromIcons(icons, 64, { x: 0, y: 0 }, { x: 1600, y: 1000 })
    run(c, 3)
    const single = zNear(c, { x: 800, y: 500 })
    const stack = zNear(c, { x: 650, y: 500 })
    expect(single).toBeGreaterThan(3)
    expect(stack).toBeGreaterThan(single * 2)
    expect(c.lastMotion).toBeLessThan(0.05)
  })

  it('köşe kalkıp bırakılınca düzleşir', () => {
    const c = new Cloth(place)
    const corner = place.point(1, 1)
    c.grab(corner)
    run(c, 0.5)
    expect(xyz(c, c.index(c.nx - 1, c.ny - 1)).z).toBeGreaterThan(40)
    c.release()
    run(c, 3)
    expect(maxZ(c)).toBeLessThan(0.5)
    expect(c.isSettled).toBe(true)
  })

  it('katlanan köşe üstte yatar', () => {
    const c = new Cloth(place)
    const from = place.point(1, 1)
    const to = place.point(0.45, 0.45)
    c.grab(from)
    drag(c, from, to)
    c.release()
    for (let i = 0; i < 240 && !c.isSettled; i++) c.step(1 / 60)
    const tip = xyz(c, c.index(c.nx - 1, c.ny - 1))
    expect(tip.z).toBeGreaterThan(c.params.thickness * 0.8)
    expect(tip.z).toBeLessThan(20)
    expect(Math.hypot(tip.x - to.x, tip.y - to.y)).toBeLessThan(120)
    expect(c.isSettled).toBe(true)
    expect(maxZ(c)).toBeLessThan(60)
  })

  it('hızlı sürükleme fırlatmaz', () => {
    const c = new Cloth(place)
    const target = { x: place.center.x, y: place.center.y }
    c.grab(target)
    for (let i = 0; i < 18; i++) {
      target.x += 50
      c.moveGrab(target)
      c.step(1 / 60)
    }
    const atRelease = c.fittedPlacement().center
    c.release()
    let peak = 0
    for (let i = 0; i < 420 && !c.isSettled; i++) {
      c.step(1 / 60)
      peak = Math.max(peak, maxZ(c))
    }
    expect(peak).toBeLessThan(250)
    const end = c.fittedPlacement().center
    expect(Math.hypot(end.x - atRelease.x, end.y - atRelease.y)).toBeLessThan(200)
    expect(c.isSettled).toBe(true)
  })

  it('ortadan sürükleyince kırışmadan bütün halı gider', () => {
    const c = new Cloth(place)
    const target = { x: place.center.x, y: place.center.y }
    c.grab(target)
    let worst = 0
    for (let i = 0; i < 40; i++) {
      target.x += 15
      target.y += 6
      c.moveGrab(target)
      c.step(1 / 60)
      const g = c.grabbed
      expect(g).not.toBeNull()
      const gx = c.pos[g! * 3]
      const gy = c.pos[g! * 3 + 1]
      const p = c.pos
      for (let k = 0; k < c.count; k++) {
        if (Math.hypot(p[k * 3] - gx, p[k * 3 + 1] - gy) > 150) worst = Math.max(worst, p[k * 3 + 2])
      }
    }
    expect(worst).toBeLessThan(12)
    const moved = c.fittedPlacement().center
    expect(Math.hypot(moved.x - place.center.x, moved.y - place.center.y)).toBeGreaterThan(500)
  })

  it('katlı köşeyi tekrar tutunca açılır', () => {
    const c = new Cloth(place)
    const corner = place.point(1, 1)
    const to = place.point(0.55, 0.55)
    c.grab(corner)
    drag(c, corner, to)
    c.release()
    for (let i = 0; i < 240 && !c.isSettled; i++) c.step(1 / 60)
    const tipIndex = c.index(c.nx - 1, c.ny - 1)
    const tip = xyz(c, tipIndex)
    expect(tip.z).toBeGreaterThan(3)
    c.grab({ x: tip.x - 4, y: tip.y - 4 })
    expect(c.grabbed).toBe(tipIndex)
    const start = { x: tip.x, y: tip.y }
    drag(c, start, corner)
    c.release()
    for (let i = 0; i < 300 && !c.isSettled; i++) c.step(1 / 60)
    expect(maxZ(c)).toBeLessThan(15)
    const end = xyz(c, tipIndex)
    expect(Math.hypot(end.x - corner.x, end.y - corner.y)).toBeLessThan(60)
  })

  it('kat izinin yanında yalnız üst katman tutulur', () => {
    const view = { x: 1920, y: 1080 }
    const w = view.x * 0.42
    const p = new RugPlacement({ x: view.x * 0.5, y: view.y * 0.5 }, 0, { x: w, y: w / 1.5 })
    const c = new Cloth(p)
    const corner = p.point(1, 1)
    const to = p.point(0.55, 0.55)
    c.grab(corner)
    drag(c, corner, to)
    c.release()
    for (let i = 0; i < 240 && !c.isSettled; i++) c.step(1 / 60)
    const spots: Array<[number, number]> = [
      [0.8, 0.95],
      [0.85, 0.75],
      [0.75, 0.85]
    ]
    for (const [u, v] of spots) {
      const q = xyz(c, c.index(Math.trunc(u * (c.nx - 1)), Math.trunc(v * (c.ny - 1))))
      c.grab({ x: q.x, y: q.y })
      const zs = c.grabPatch.map((pin) => c.pos[pin.k * 3 + 2])
      expect(zs.length).toBeGreaterThan(0)
      expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(c.collisionRadius * 2)
      c.release()
    }
  })

  it('üstüne kapanan yeri tanır', () => {
    const c = new Cloth(place)
    expect(c.isCovered({ x: 0.5, y: 0.5 })).toBe(false)
    const corner = place.point(1, 1)
    const to = place.point(0.55, 0.55)
    c.grab(corner)
    drag(c, corner, to)
    c.release()
    for (let i = 0; i < 240 && !c.isSettled; i++) c.step(1 / 60)
    expect(c.isCovered({ x: 0.6, y: 0.6 })).toBe(true)
    expect(c.isCovered({ x: 0.15, y: 0.15 })).toBe(false)
  })

  it('adım döngüsü tutulurken çalışır', () => {
    const c = new Cloth(place)
    c.grab(place.point(1, 1))
    for (let i = 0; i < 60; i++) {
      c.moveGrab({ x: 700, y: 400 })
      c.step(1 / 60)
    }
    expect(c.grabbed).not.toBeNull()
  })
})
