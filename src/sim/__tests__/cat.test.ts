import { describe, expect, it } from 'vitest'
import { Cat } from '../cat'
import type { Vec2 } from '../vec'

const rug = { x: 800, y: 533 }

function run(cats: Cat[], seconds: number, size: Vec2, each: (cat: Cat) => void = () => {}): void {
  const steps = Math.trunc(seconds * 60)
  for (let n = 0; n < steps; n++) {
    for (let i = 0; i < cats.length; i++) {
      const others = cats.filter((_, j) => j !== i).map((cat) => cat.pos)
      cats[i]?.update(1 / 60, size, others)
      const cat = cats[i]
      if (cat) each(cat)
    }
  }
}

describe('Cat', () => {
  it('halının içinde kalır ve iki dakikada her hareketi yapar', () => {
    const cats = [0, 1, 2, 3].map((i) => new Cat({ x: i * 60 - 90, y: 0 }, 0, 90, BigInt(i + 1)))
    const seen = new Set<string>()
    let maxOut = -Infinity
    run(cats, 120, rug, (cat) => {
      const pose = cat.pose
      seen.add(pose.anim)
      maxOut = Math.max(maxOut, Math.abs(pose.pos.x) - rug.x / 2, Math.abs(pose.pos.y) - rug.y / 2)
      expect(pose.frame).toBeGreaterThanOrEqual(0)
      expect(pose.frame).toBeLessThan(Cat.frames)
    })
    expect(maxOut).toBeLessThan(-10)
    expect([...seen].sort()).toEqual(['belly', 'lookup', 'scratch', 'walk'])
  })

  it('yürüme kareleri alınan yola bağlıdır', () => {
    const cat = new Cat({ x: -300, y: 0 }, 0, 90, 7n)
    let frames = 0
    let moved = 0
    let last = { ...cat.pos }
    for (let n = 0; n < 600; n++) {
      cat.update(1 / 60, rug, [])
      const pose = cat.pose
      if (pose.anim === 'walk' && pose.frame !== 0) {
        frames++
        moved += Math.hypot(cat.pos.x - last.x, cat.pos.y - last.y)
      }
      last = { ...cat.pos }
    }
    expect(moved).toBeGreaterThan(50)
    expect(frames).toBeGreaterThan(0)
  })

  it('tutulunca halının dışına çıkar, bırakılınca geri döner', () => {
    const cat = new Cat({ x: 0, y: 0 }, 0, 90, 5n)
    cat.pickUp()
    cat.carry({ x: 900, y: 0 })
    cat.update(1 / 60, rug, [])
    expect(cat.pose.lifted).toBe(true)
    expect(cat.pose.pos.x).toBe(900)
    cat.drop()
    cat.update(1 / 60, rug, [])
    expect(cat.pose.lifted).toBe(false)
    expect(Math.abs(cat.pos.x)).toBeLessThan(rug.x / 2)
  })

  it('kapanmış bölgeden çıkar ve geri girmez', () => {
    const ok = (p: Vec2) => p.x < 0
    const cat = new Cat({ x: 100, y: 0 }, 0, 90, 11n)
    let maxRight = -Infinity
    for (let f = 0; f < 60 * 60; f++) {
      cat.update(1 / 60, rug, [], ok)
      if (f > 120) maxRight = Math.max(maxRight, cat.pos.x)
    }
    expect(maxRight).toBeLessThan(1)
  })

  it('küçülen halı kediyi içeri çeker', () => {
    const cats = [new Cat({ x: 350, y: 200 }, 0, 90, 3n)]
    run(cats, 0.1, { x: 300, y: 200 })
    expect(Math.abs(cats[0]?.pos.x ?? 999)).toBeLessThanOrEqual(150)
    expect(Math.abs(cats[0]?.pos.y ?? 999)).toBeLessThanOrEqual(100)
  })
})
