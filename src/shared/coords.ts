import type { Vec2 } from '../sim/vec'

/** Sanal masaüstünün DIP sınırları. Orijin birincil ekranın sol üstü, y aşağı. */
export interface Desk {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Sim dünyası y-yukarıdır (orijin sol alt).
 * Ekran DIP'i y-aşağıdır (orijin sol üst).
 * simY = virtualBottom - screenY
 */
export function toSim(screenX: number, screenY: number, virtualBottom: number): Vec2 {
  return { x: screenX, y: virtualBottom - screenY }
}

export function fromSim(simX: number, simY: number, virtualBottom: number): Vec2 {
  return { x: simX, y: virtualBottom - simY }
}

/** Ekran DIP'i → birleşik sim. Orijin sanal masaüstünün sol altı. */
export function screenToSim(screenX: number, screenY: number, desktop: Desk): Vec2 {
  return { x: screenX - desktop.x, y: desktop.y + desktop.height - screenY }
}

export function simToScreen(simX: number, simY: number, desktop: Desk): Vec2 {
  return { x: desktop.x + simX, y: desktop.y + desktop.height - simY }
}

/** Bu ekranın sol alt köşesi, sim koordinatında. Shader origin budur. */
export function screenOrigin(bounds: Desk, desktop: Desk): Vec2 {
  return screenToSim(bounds.x, bounds.y + bounds.height, desktop)
}

/** İkon helper'ından gelen fiziksel piksel → DIP. */
export function physToDip(x: number, y: number, scaleFactor: number): Vec2 {
  return { x: x / scaleFactor, y: y / scaleFactor }
}

export function dipToPhys(x: number, y: number, scaleFactor: number): Vec2 {
  return { x: x * scaleFactor, y: y * scaleFactor }
}
