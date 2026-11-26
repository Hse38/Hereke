import type { Vec2 } from '../sim/vec'

/** Lens ekranın tam üstünde. z=0 masaüstü piksele oturur; kalkan kısım perspektifle büyür. */
export const cameraHeight = 2400

export class ScreenCamera {
  origin: Vec2
  size: Vec2

  constructor(origin: Vec2, size: Vec2) {
    this.origin = origin
    this.size = size
  }

  get centerX(): number {
    return this.origin.x + this.size.x * 0.5
  }

  get centerY(): number {
    return this.origin.y + this.size.y * 0.5
  }

  contains(x: number, y: number): boolean {
    return x >= this.origin.x && y >= this.origin.y && x < this.origin.x + this.size.x && y < this.origin.y + this.size.y
  }

  /** Shader'daki project ile aynı. Sonuç bu ekranda görülen sim noktası. */
  project(x: number, y: number, z: number): Vec2 {
    const s = cameraHeight / (cameraHeight - z)
    return {
      x: this.centerX + (x - this.centerX) * s,
      y: this.centerY + (y - this.centerY) * s
    }
  }

  unproject(x: number, y: number, z: number): Vec2 {
    const s = (cameraHeight - z) / cameraHeight
    return {
      x: this.centerX + (x - this.centerX) * s,
      y: this.centerY + (y - this.centerY) * s
    }
  }
}

export function pointInTriangle(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): boolean {
  const cross = (ux: number, uy: number, vx: number, vy: number) => ux * vy - uy * vx
  const d1 = cross(bx - ax, by - ay, px - ax, py - ay)
  const d2 = cross(cx - bx, cy - by, px - bx, py - by)
  const d3 = cross(ax - cx, ay - cy, px - cx, py - cy)
  const neg = d1 < 0 || d2 < 0 || d3 < 0
  const pos = d1 > 0 || d2 > 0 || d3 > 0
  return !(neg && pos)
}
