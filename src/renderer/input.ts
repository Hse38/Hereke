export interface PointerHandlers {
  down(x: number, y: number, button: number): void
  move(x: number, y: number): void
  up(): void
}

/** Canvas üstündeki işaretçi. Sürükleme pencere dışına çıksa da sürer. */
export function bindPointer(canvas: HTMLCanvasElement, handlers: PointerHandlers): void {
  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 2) return
    canvas.setPointerCapture(e.pointerId)
    const p = local(e)
    handlers.down(p.x, p.y, e.button)
  })
  canvas.addEventListener('pointermove', (e) => {
    const p = local(e)
    handlers.move(p.x, p.y)
  })
  const end = (e: PointerEvent) => {
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
    handlers.up()
  }
  canvas.addEventListener('pointerup', end)
  canvas.addEventListener('pointercancel', end)
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
}
