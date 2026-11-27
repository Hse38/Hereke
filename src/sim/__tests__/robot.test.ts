import { describe, expect, it } from 'vitest'
import { Robot } from '../robot'

describe('Robot', () => {
  it('halının içinde kalır', () => {
    const rug = { x: 800, y: 533 }
    const robot = new Robot({ x: 0, y: 0 }, 0.4, 9n)
    const margin = Robot.diameter * 0.45
    for (let n = 0; n < 60 * 30; n++) robot.update(1 / 60, rug)
    expect(Math.abs(robot.pos.x)).toBeLessThanOrEqual(rug.x / 2 - margin + 0.01)
    expect(Math.abs(robot.pos.y)).toBeLessThanOrEqual(rug.y / 2 - margin + 0.01)
  })

  it('tutulunca olduğu yerde kalır', () => {
    const robot = new Robot({ x: 10, y: 20 }, 0, 4n)
    robot.pickUp()
    robot.carry({ x: 400, y: -20 })
    robot.update(1 / 60, { x: 800, y: 533 })
    expect(robot.pose.lifted).toBe(true)
    expect(robot.pos.x).toBe(400)
    robot.drop()
    expect(robot.pose.lifted).toBe(false)
  })
})
