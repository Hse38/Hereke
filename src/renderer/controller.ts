import { Cat } from '../sim/cat'
import { Cloth, ClothParams, RugPlacement } from '../sim/cloth'
import { FoldAnimation } from '../sim/foldAnimation'
import { HeightField } from '../sim/heightField'
import { Robot } from '../sim/robot'
import type { Vec2 } from '../sim/vec'
import { screenToSim, simToScreen, type Desk } from '../shared/coords'
import { featureDefaults, type Features } from '../shared/features'
import { localeOf, t } from '../shared/i18n'
import type { BootState, MeshState, PatternInfo, PlacementDTO, RugCommand, ScreenView, SpritePose } from '../shared/state'
import { sanitizeTuning, type TuningDTO } from '../shared/tuning'
import { ScreenCamera, pointInTriangle } from './camera'
import { EditBar } from './editBar'
import { loadCatSheets, loadPattern } from './gl/textures'
import { RugRenderer } from './gl/renderer'
import { bindPointer } from './input'

const stepDt = 1 / 60

type Drag =
  | { kind: 'grab' }
  | { kind: 'move'; startX: number; startY: number; from: RugPlacement }
  | { kind: 'resize'; corner: number; from: RugPlacement }
  | { kind: 'cat'; index: number }
  | { kind: 'robot' }

interface Fold {
  t: number
  duration: number
  reverse: boolean
  anim: FoldAnimation
  done: () => void
}

type Api = NonNullable<Window['rug']>

/**
 * Halı. Sim birincil ekranda koşar; diğer ekranlar aynı kumaşı kendi kamerasıyla çizer.
 * Sim y-yukarı kalır. dt sabit 1/60. Halı oturmuşsa ve sürükleme yoksa kare istenmez.
 */
export class RugController {
  private readonly renderer: RugRenderer
  private readonly handles: HTMLElement[]
  private readonly editBar: EditBar
  private api: Api | null = null
  private cloth: Cloth | null = null
  private drag: Drag | null = null
  private fold: Fold | null = null
  private editMode = false
  private needsDraw = true
  private meshDirty = true
  private looping = false
  private saveWhenSettled = false
  private acc = 0
  private last = 0
  private host = true
  private viewW = 1
  private viewH = 1
  private bounds: Desk = { x: 0, y: 0, width: 1, height: 1 }
  private origin = { x: 0, y: 0 }
  private desktop: Desk = { x: 0, y: 0, width: 1, height: 1 }
  private screenCams: ScreenCamera[] = []
  private pointerX = 0
  private pointerY = 0
  private capturing = false
  private patternToken = 0
  private patterns: PatternInfo[] = []
  private patternId = 'yahyali'
  private saved: PlacementDTO | null = null
  private features: Features = { ...featureDefaults }
  private floor: HeightField | null = null
  private cats: { kind: number; cat: Cat }[] = []
  private robot: Robot | null = null
  private remoteSprites: SpritePose[] = []
  private tuning: TuningDTO = sanitizeTuning(undefined)
  private readonly proj = { data: new Float32Array(0) }
  private sideThickness = 6
  private shadowAlpha = 0.22
  private cornerRadius = 16

  constructor(
    private readonly canvas: HTMLCanvasElement,
    handleRoot: HTMLElement,
    toolbar: HTMLElement
  ) {
    this.renderer = new RugRenderer(canvas)
    this.handles = [0, 1, 2, 3].map(() => {
      const el = document.createElement('div')
      el.className = 'handle'
      el.hidden = true
      handleRoot.append(el)
      return el
    })
    this.editBar = new EditBar(
      toolbar,
      (id) => {
        this.api?.pickPattern(id)
        void this.setPattern(id)
      },
      (id) => this.api?.deletePattern(id),
      () => this.api?.addPattern(),
      () => this.stow()
    )
    bindPointer(canvas, {
      down: (x, y, button) => this.api?.pointer('down', this.bounds.x + x, this.bounds.y + y, button),
      move: (x, y) => this.api?.pointer('move', this.bounds.x + x, this.bounds.y + y, 0),
      up: () => this.api?.pointer('up', this.pointerX, this.pointerY, 0)
    })
    window.addEventListener('resize', () => {
      this.needsDraw = true
      this.wake()
    })
  }

  /** Halının üstündeyken pencere tıklamayı yer. Dışarıda masaüstüne geçer. */
  private syncCapture(): void {
    const q = this.sim(this.pointerX, this.pointerY)
    const local = this.localOf(q.x, q.y)
    const capture =
      this.drag !== null ||
      this.editMode ||
      this.editBar.hit(local.x, local.y) ||
      (!!this.cloth && this.fold === null && (this.catAt(q) !== null || this.robotAt(q) || this.clothHit(q)))
    if (capture === this.capturing) return
    this.capturing = capture
    this.api?.setCapture(capture)
  }

  async start(): Promise<void> {
    const api = window.rug
    if (!api) throw new Error('preload yok')
    this.api = api
    const boot = await api.boot()
    this.applyBoot(boot)
    api.onCursor((x, y) => {
      if (!this.host) return
      this.pointerX = x
      this.pointerY = y
      if (this.drag) this.mouseMove(x, y)
      else this.syncCapture()
    })
    api.onPointer((type, x, y, button) => {
      if (!this.host) return
      if (type === 'down') this.mouseDown(x, y, button)
      else if (type === 'move') this.mouseMove(x, y)
      else this.mouseUp()
    })
    api.onMesh((mesh) => {
      if (!this.host) this.applyMesh(mesh)
    })
    api.onCommand((cmd) => this.onCommand(cmd))
    api.onIcons((centers, iconSize) => {
      if (!this.host) return
      this.applyIcons(centers, iconSize)
    })
    this.resize()
    await this.setPattern(boot.patternId)
    try {
      this.renderer.cats = await loadCatSheets(this.renderer.gl)
    } catch (err) {
      console.error('kedi dokuları yok', err)
    }
    if (this.host && !boot.hidden) {
      const placement = boot.placement ? fromDTO(boot.placement) : this.defaultPlacement()
      this.show(placement)
    } else {
      this.clearFrame()
      if (!this.host) this.api?.requestMesh()
    }
    if (this.host) this.api.requestIcons()
    this.wake()
  }

  private applyBoot(boot: BootState): void {
    document.documentElement.lang = boot.locale
    this.host = boot.host
    this.bounds = boot.bounds
    this.origin = boot.origin
    this.desktop = boot.desktop
    this.viewW = Math.max(1, boot.bounds.width)
    this.viewH = Math.max(1, boot.bounds.height)
    this.screenCams = boot.screens.map((view: ScreenView) => new ScreenCamera(view.origin, view.size))
    this.tuning = boot.tuning
    this.sideThickness = boot.tuning.sideThickness
    this.shadowAlpha = boot.tuning.shadowAlpha
    this.cornerRadius = boot.tuning.cornerRadius
    this.patterns = boot.patterns
    this.patternId = boot.patternId
    this.saved = boot.placement
    this.features = boot.features
    const locale = localeOf(boot.locale)
    this.editBar.setLabels(t(locale, 'add'), t(locale, 'trash'), t(locale, 'deletePattern'))
    this.editBar.setPatterns(boot.patterns, boot.patternId)
  }

  private onCommand(cmd: RugCommand): void {
    if (cmd.type === 'pattern') {
      void this.setPattern(cmd.id)
      return
    }
    if (cmd.type === 'patterns') {
      this.patterns = cmd.patterns
      this.editBar.setPatterns(cmd.patterns, cmd.selected)
      if (cmd.selected !== this.patternId) void this.setPattern(cmd.selected)
      return
    }
    if (!this.host) {
      if (cmd.type === 'tuning') {
        this.tuning = cmd.tuning
        this.sideThickness = cmd.tuning.sideThickness
        this.shadowAlpha = cmd.tuning.shadowAlpha
        this.cornerRadius = cmd.tuning.cornerRadius
        this.meshDirty = true
        this.needsDraw = true
        this.wake()
      }
      return
    }
    if (cmd.type === 'stow') this.stow()
    else if (cmd.type === 'show') this.showAnimated(this.saved ? fromDTO(this.saved) : this.defaultPlacement())
    else if (cmd.type === 'reset') this.showAnimated(this.defaultPlacement())
    else if (cmd.type === 'tuning') this.applyTuning(cmd.tuning, cmd.rebuild)
    else if (cmd.type === 'features') this.applyFeatures(cmd.features)
  }

  private async setPattern(id: string): Promise<void> {
    const item = this.patterns.find((pattern) => pattern.id === id) ?? this.patterns[0]
    if (!item) return
    const token = ++this.patternToken
    this.patternId = item.id
    this.editBar.select(item.id)
    const gl = this.renderer.gl
    const next = await loadPattern(gl, item.url)
    if (token !== this.patternToken) {
      gl.deleteTexture(next)
      return
    }
    const prev = this.renderer.pattern
    this.renderer.pattern = next
    if (prev) gl.deleteTexture(prev)
    this.needsDraw = true
    this.wake()
  }

  private applyTuning(tuning: TuningDTO, rebuild: boolean): void {
    this.tuning = tuning
    this.sideThickness = tuning.sideThickness
    this.shadowAlpha = tuning.shadowAlpha
    this.cornerRadius = tuning.cornerRadius
    const cloth = this.cloth
    if (cloth && rebuild) {
      const fitted = cloth.fittedPlacement()
      this.show(new RugPlacement(fitted.center, fitted.angle, fitted.size))
    } else if (cloth) {
      cloth.setParams(paramsFrom(cloth.params, tuning))
    }
    this.meshDirty = true
    this.needsDraw = true
    this.wake()
  }

  private defaultPlacement(): RugPlacement {
    const w = this.bounds.width * 0.42
    return new RugPlacement(
      { x: this.origin.x + this.bounds.width / 2, y: this.origin.y + this.bounds.height / 2 },
      0,
      { x: w, y: w / 1.5 }
    )
  }

  private show(placement: RugPlacement): void {
    const cloth = new Cloth(placement, this.tuning.columns)
    cloth.setParams(paramsFrom(cloth.params, this.tuning))
    cloth.floor = this.features.bumps ? this.floor : null
    this.cloth = cloth
    this.syncActors()
    this.meshDirty = true
    this.needsDraw = true
  }

  private showAnimated(placement: RugPlacement): void {
    this.fold = null
    this.drag = null
    this.editMode = false
    this.show(placement)
    this.fold = { t: 0, duration: 1.5, reverse: true, anim: new FoldAnimation(placement), done: () => {} }
    this.api?.setHidden(false)
    this.saved = toDTO(placement)
    this.wake()
  }

  private stow(): void {
    const cloth = this.cloth
    if (!cloth || this.fold) return
    const placement = cloth.fittedPlacement()
    placement.angle = 0
    cloth.release()
    this.drag = null
    this.editMode = false
    this.canvas.style.cursor = ''
    this.fold = {
      t: 0,
      duration: 1.7,
      reverse: false,
      anim: new FoldAnimation(placement),
      done: () => this.api?.setHidden(true)
    }
    this.syncCapture()
    this.wake()
  }

  private hideRug(): void {
    this.cloth = null
    this.drag = null
    this.editMode = false
    this.clearFrame()
  }

  private publish(): void {
    if (!this.host) return
    const cloth = this.cloth
    if (!cloth) {
    this.api?.publishMesh({
      hidden: true,
      placement: null,
      columns: this.tuning.columns,
      pos: new Float32Array(0),
      edit: false,
      sprites: []
    })
      return
    }
    this.api?.publishMesh({
      hidden: false,
      placement: toDTO(cloth.fittedPlacement()),
      columns: this.tuning.columns,
      pos: new Float32Array(cloth.pos),
      edit: this.editMode && this.fold === null,
      sprites: this.spritePoses()
    })
  }

  private applyMesh(mesh: MeshState): void {
    if (mesh.hidden || !mesh.placement || mesh.pos.length === 0) {
      this.cloth = null
      this.editMode = false
      this.needsDraw = true
      this.wake()
      return
    }
    const placement = fromDTO(mesh.placement)
    const pos = mesh.pos instanceof Float32Array ? mesh.pos : Float32Array.from(mesh.pos)
    if (!this.cloth || this.cloth.pos.length !== pos.length) this.cloth = new Cloth(placement, mesh.columns)
    const cloth = this.cloth
    if (!cloth || cloth.pos.length !== pos.length) return
    cloth.restSize.x = placement.size.x
    cloth.restSize.y = placement.size.y
    cloth.pos.set(pos)
    this.editMode = mesh.edit
    this.remoteSprites = mesh.sprites ?? []
    this.meshDirty = true
    this.needsDraw = true
    this.wake()
  }

  private persist(placement: RugPlacement): void {
    const dto = toDTO(placement)
    this.saved = dto
    this.api?.savePlacement(dto)
  }

  private camera(): ScreenCamera {
    return new ScreenCamera(this.origin, { x: this.viewW, y: this.viewH })
  }

  private cameraAt(q: Vec2): ScreenCamera {
    for (const cam of this.screenCams) {
      if (cam.contains(q.x, q.y)) return cam
    }
    return this.camera()
  }

  private sim(screenX: number, screenY: number): Vec2 {
    return screenToSim(screenX, screenY, this.desktop)
  }

  private localOf(simX: number, simY: number): Vec2 {
    const screen = simToScreen(simX, simY, this.desktop)
    return { x: screen.x - this.bounds.x, y: screen.y - this.bounds.y }
  }

  private onScreen(simX: number, simY: number, margin = 0): boolean {
    const p = this.localOf(simX, simY)
    return p.x >= -margin && p.y >= -margin && p.x <= this.bounds.width + margin && p.y <= this.bounds.height + margin
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1
    const w = Math.max(1, this.canvas.clientWidth)
    const h = Math.max(1, this.canvas.clientHeight)
    const pw = Math.max(1, Math.round(w * dpr))
    const ph = Math.max(1, Math.round(h * dpr))
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw
      this.canvas.height = ph
      this.renderer.invalidateMasks()
      this.needsDraw = true
    }
    this.viewW = this.canvas.clientWidth > 0 ? w : this.bounds.width
    this.viewH = this.canvas.clientHeight > 0 ? h : this.bounds.height
  }

  private alive(): boolean {
    const cloth = this.cloth
    return (
      this.fold !== null ||
      this.drag !== null ||
      (cloth !== null && (cloth.grabbed !== null || !cloth.isSettled)) ||
      this.needsDraw ||
      (this.host && this.fold === null && this.features.cats && this.cats.length > 0) ||
      (this.host && this.fold === null && this.features.robot && this.robot !== null)
    )
  }

  private wake(): void {
    if (this.looping) return
    this.looping = true
    this.last = performance.now()
    requestAnimationFrame((t) => this.frame(t))
  }

  private frame(now: number): void {
    this.resize()
    if (!this.host) {
      if (this.needsDraw) this.render()
      if (this.needsDraw) requestAnimationFrame((t) => this.frame(t))
      else this.looping = false
      return
    }
    let dt = (now - this.last) / 1000
    this.last = now
    if (dt > 0.1) dt = 0.1
    this.acc += dt
    let stepped = false
    let steps = 0
    while (this.acc >= stepDt && steps < 3) {
      if (this.simStep()) stepped = true
      this.acc -= stepDt
      steps++
    }
    if (stepped || this.needsDraw) this.render()
    if (this.alive()) requestAnimationFrame((t) => this.frame(t))
    else this.looping = false
  }

  private simStep(): boolean {
    if (this.fold) {
      this.stepFold()
      return true
    }
    const moved = this.stepActors()
    const cloth = this.cloth
    if (cloth && (!cloth.isSettled || this.drag !== null || cloth.grabbed !== null)) {
      cloth.step(stepDt)
      this.meshDirty = true
      this.needsDraw = true
    }
    if (this.saveWhenSettled && this.drag === null && cloth?.isSettled) {
      this.saveWhenSettled = false
      this.persist(cloth.fittedPlacement())
    }
    return moved || this.meshDirty
  }

  private stepFold(): void {
    const fold = this.fold
    const cloth = this.cloth
    if (!fold || !cloth) return
    fold.t += stepDt
    const progress = fold.reverse ? 1 - fold.t / fold.duration : fold.t / fold.duration
    const clamped = Math.min(Math.max(progress, 0), 1)
    cloth.pose((u, v, out) => {
      fold.anim.positionInto(u, v, clamped, out)
    })
    this.meshDirty = true
    this.needsDraw = true
    if (fold.t < fold.duration) return
    this.fold = null
    if (fold.reverse) {
      cloth.flatten(fold.anim.placement)
      this.saveWhenSettled = true
    } else this.hideRug()
    fold.done()
  }

  private clearFrame(): void {
    this.renderer.clear(this.canvas.width, this.canvas.height)
    this.needsDraw = false
    this.placeChrome()
    this.publish()
  }

  private render(): void {
    const cloth = this.cloth
    this.needsDraw = false
    if (!cloth) {
      this.clearFrame()
      return
    }
    this.renderer.draw({
      cloth,
      viewW: this.viewW,
      viewH: this.viewH,
      originX: this.origin.x,
      originY: this.origin.y,
      pixelW: this.canvas.width,
      pixelH: this.canvas.height,
      rebuild: this.meshDirty,
      sideThickness: this.sideThickness,
      shadowAlpha: this.shadowAlpha,
      cornerRadius: this.cornerRadius,
      sprites: this.host ? this.spritePoses() : this.remoteSprites
    })
    this.meshDirty = false
    this.placeChrome()
    this.publish()
  }

  private placeChrome(): void {
    const show = this.editMode && this.cloth !== null && this.fold === null
    const placement = show ? this.cloth?.fittedPlacement() : null
    const rect = this.canvas.getBoundingClientRect()
    for (let k = 0; k < this.handles.length; k++) {
      const el = this.handles[k]
      if (!el) continue
      if (!placement) {
        el.hidden = true
        el.classList.remove('active')
        continue
      }
      const c = placement.corners()[k]
      if (!c || !this.onScreen(c.x, c.y, 24)) {
        el.hidden = true
        el.classList.remove('active')
        continue
      }
      const css = this.localOf(c.x, c.y)
      el.hidden = false
      el.style.left = `${rect.left + css.x}px`
      el.style.top = `${rect.top + css.y}px`
      const active = this.drag?.kind === 'resize' && this.drag.corner === k
      el.classList.toggle('active', active)
    }
    const home = placement != null && this.onScreen(placement.center.x, placement.center.y)
    this.editBar.show(show && home)
    if (!placement || !home) return
    let lowest = Infinity
    const corners = placement.corners()
    for (let k = 0; k < corners.length; k++) {
      const c = corners[k]
      if (c && c.y < lowest) lowest = c.y
    }
    const css = this.localOf(placement.center.x, lowest)
    this.editBar.place(rect.left + css.x, rect.top + css.y + 26)
  }

  private clothHit(q: Vec2): boolean {
    const cloth = this.cloth
    if (!cloth) return false
    const cam = this.cameraAt(q)
    const n = cloth.count
    if (this.proj.data.length < n * 2) this.proj.data = new Float32Array(n * 2)
    const projected = this.proj.data
    const pos = cloth.pos
    let loX = Infinity
    let loY = Infinity
    let hiX = -Infinity
    let hiY = -Infinity
    for (let k = 0; k < n; k++) {
      const p = cam.project(pos[k * 3] ?? 0, pos[k * 3 + 1] ?? 0, pos[k * 3 + 2] ?? 0)
      projected[k * 2] = p.x
      projected[k * 2 + 1] = p.y
      if (p.x < loX) loX = p.x
      if (p.y < loY) loY = p.y
      if (p.x > hiX) hiX = p.x
      if (p.y > hiY) hiY = p.y
    }
    if (q.x < loX || q.y < loY || q.x > hiX || q.y > hiY) return false
    const I = cloth.indices
    for (let t = 0; t < I.length; t += 3) {
      const ia = I[t] ?? 0
      const ib = I[t + 1] ?? 0
      const ic = I[t + 2] ?? 0
      if (
        pointInTriangle(
          q.x,
          q.y,
          projected[ia * 2] ?? 0,
          projected[ia * 2 + 1] ?? 0,
          projected[ib * 2] ?? 0,
          projected[ib * 2 + 1] ?? 0,
          projected[ic * 2] ?? 0,
          projected[ic * 2 + 1] ?? 0
        )
      ) {
        return true
      }
    }
    return false
  }

  private editTarget(q: Vec2): { kind: 'corner'; k: number } | { kind: 'body' } | null {
    const p = this.cloth?.fittedPlacement()
    if (!p) return null
    const corners = p.corners()
    for (let k = 0; k < corners.length; k++) {
      const c = corners[k]
      if (!c) continue
      if (Math.hypot(c.x - q.x, c.y - q.y) < 9) return { kind: 'corner', k }
    }
    const ax = p.axisX()
    const ay = p.axisY()
    const dx = q.x - p.center.x
    const dy = q.y - p.center.y
    const lx = dx * ax.x + dy * ax.y
    const ly = dx * ay.x + dy * ay.y
    if (Math.abs(lx) <= p.size.x / 2 && Math.abs(ly) <= p.size.y / 2) return { kind: 'body' }
    return null
  }

  private mouseDown(x: number, y: number, button: number): void {
    const cloth = this.cloth
    if (!cloth || this.fold) return
    this.pointerX = x
    this.pointerY = y
    const q = this.sim(x, y)
    if (button === 2) {
      if (this.editMode) this.editMode = false
      else if (this.clothHit(q)) this.editMode = true
      this.syncCapture()
      this.needsDraw = true
      this.wake()
      return
    }
    if (this.editMode) {
      const target = this.editTarget(q)
      if (!target) {
        this.editMode = false
        this.syncCapture()
        this.needsDraw = true
        this.wake()
        return
      }
      const flat = cloth.fittedPlacement()
      flat.angle = 0
      cloth.flatten(flat)
      this.meshDirty = true
      if (target.kind === 'corner') this.drag = { kind: 'resize', corner: target.k, from: flat }
      else this.drag = { kind: 'move', startX: q.x, startY: q.y, from: flat }
    } else {
      const actor = this.actorAt(q)
      if (actor === 'robot' && this.robot) {
        this.robot.pickUp()
        this.robot.carry(this.rugLocal(q))
        this.drag = { kind: 'robot' }
      } else if (typeof actor === 'number') {
        const cat = this.cats[actor]
        if (cat) {
          cat.cat.pickUp()
          cat.cat.carry(this.rugLocal(q))
          this.drag = { kind: 'cat', index: actor }
        }
      } else if (this.clothHit(q)) {
        const cam = this.cameraAt(q)
        cloth.grab(cam.unproject(q.x, q.y, 0))
        cloth.moveGrab(cam.unproject(q.x, q.y, cloth.params.grabLift))
        this.drag = { kind: 'grab' }
      }
    }
    if (!this.drag) {
      this.syncCapture()
      return
    }
    this.syncCapture()
    this.canvas.style.cursor = 'grabbing'
    this.needsDraw = true
    this.wake()
  }

  private mouseMove(x: number, y: number): void {
    this.pointerX = x
    this.pointerY = y
    this.syncCapture()
    const cloth = this.cloth
    const drag = this.drag
    if (!cloth || !drag || this.fold) return
    const q = this.sim(x, y)
    if (drag.kind === 'grab') {
      const cam = this.cameraAt(q)
      cloth.moveGrab(cam.unproject(q.x, q.y, cloth.params.grabLift))
    } else if (drag.kind === 'move') {
      cloth.flatten(
        new RugPlacement(
          { x: drag.from.center.x + (q.x - drag.startX), y: drag.from.center.y + (q.y - drag.startY) },
          drag.from.angle,
          drag.from.size
        )
      )
      this.meshDirty = true
    } else if (drag.kind === 'resize') {
      cloth.flatten(resized(drag.from, drag.corner, q, this.desktop.width))
      this.meshDirty = true
    } else if (drag.kind === 'cat') {
      this.cats[drag.index]?.cat.carry(this.rugLocal(q))
    } else {
      this.robot?.carry(this.rugLocal(q))
    }
    this.needsDraw = true
    this.wake()
  }

  private mouseUp(): void {
    if (!this.drag) return
    const drag = this.drag
    this.drag = null
    this.canvas.style.cursor = ''
    if (drag.kind === 'grab') {
      this.cloth?.release()
      this.saveWhenSettled = true
    } else if (drag.kind === 'cat') this.cats[drag.index]?.cat.drop()
    else if (drag.kind === 'robot') this.robot?.drop()
    else if (this.cloth) this.persist(this.cloth.fittedPlacement())
    this.syncCapture()
    this.needsDraw = true
    this.wake()
  }

  private applyFeatures(features: Features): void {
    this.features = features
    if (this.cloth) {
      this.cloth.floor = features.bumps ? this.floor : null
      this.cloth.wake()
    }
    this.syncActors()
    this.meshDirty = true
    this.needsDraw = true
    this.wake()
  }

  private applyIcons(centers: Vec2[], iconSize: number): void {
    if (!this.features.bumps || centers.length === 0 || iconSize <= 0) {
      this.floor = null
    } else {
      this.floor = HeightField.fromIcons(centers, iconSize, { x: 0, y: 0 }, { x: this.desktop.width, y: this.desktop.height })
    }
    if (!this.cloth) return
    this.cloth.floor = this.features.bumps ? this.floor : null
    this.cloth.wake()
    this.meshDirty = true
    this.needsDraw = true
    this.wake()
  }

  private syncActors(): void {
    const raw = this.features.catCount
    const want = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0
    if (want <= 0) this.cats = []
    else if (this.cloth && this.cats.length !== want) this.resizeCats(want)
    if (this.drag?.kind === 'cat' && this.drag.index >= this.cats.length) this.drag = null
    if (!this.features.robot) this.robot = null
    else if (!this.robot && this.cloth) this.spawnRobot()
  }

  private resizeCats(want: number): void {
    const cloth = this.cloth
    if (!cloth) return
    if (this.cats.length > want) {
      this.cats.length = want
      return
    }
    const size = cloth.restSize
    const spots = [
      { x: -size.x * 0.22, y: size.y * 0.12 },
      { x: size.x * 0.18, y: -size.y * 0.16 },
      { x: -size.x * 0.08, y: -size.y * 0.22 },
      { x: size.x * 0.24, y: size.y * 0.18 }
    ]
    while (this.cats.length < want) {
      const i = this.cats.length
      const kind = i % 4
      const pos = spots[i] ?? {
        x: Math.cos(i * 1.7) * size.x * 0.2,
        y: Math.sin(i * 1.7) * size.y * 0.2
      }
      this.cats.push({ kind, cat: new Cat(pos, kind * 1.7, 180, BigInt(i + 1) * 7919n) })
    }
  }

  private spawnRobot(): void {
    this.robot = new Robot({ x: 0, y: 0 }, 0.6, 42n)
  }

  private stepActors(): boolean {
    const cloth = this.cloth
    if (!cloth || this.fold) return false
    const size = cloth.restSize
    let any = false
    if (this.cats.length > 0) {
      const positions = this.cats.map((item) => item.cat.pos)
      for (let i = 0; i < this.cats.length; i++) {
        const others: Vec2[] = []
        for (let j = 0; j < positions.length; j++) if (j !== i) {
          const p = positions[j]
          if (p) others.push(p)
        }
        this.cats[i]?.cat.update(stepDt, size, others, (p) => !cloth.isCovered({ x: p.x / size.x + 0.5, y: p.y / size.y + 0.5 }))
      }
      any = true
    }
    if (this.robot) {
      this.robot.update(stepDt, size, (p) => !cloth.isCovered({ x: p.x / size.x + 0.5, y: p.y / size.y + 0.5 }))
      any = true
    }
    if (any) this.needsDraw = true
    return any
  }

  private spritePoses(): SpritePose[] {
    if (this.fold) return []
    const anims = ['walk', 'belly', 'scratch', 'lookup']
    const sprites: SpritePose[] = []
    for (const item of this.cats) {
      const pose = item.cat.pose
      sprites.push({
        kind: item.kind,
        anim: Math.max(0, anims.indexOf(pose.anim)),
        frame: pose.frame,
        x: pose.pos.x,
        y: pose.pos.y,
        heading: pose.heading,
        lifted: pose.lifted
      })
    }
    if (this.robot) {
      const pose = this.robot.pose
      sprites.push({
        kind: 4,
        anim: 0,
        frame: 0,
        x: pose.pos.x,
        y: pose.pos.y,
        heading: pose.heading,
        lifted: pose.lifted
      })
    }
    return sprites
  }

  private rugLocal(q: Vec2): Vec2 {
    const cloth = this.cloth
    if (!cloth) return q
    const p = cloth.fittedPlacement()
    const ax = p.axisX()
    const ay = p.axisY()
    const dx = q.x - p.center.x
    const dy = q.y - p.center.y
    return { x: dx * ax.x + dy * ax.y, y: dx * ay.x + dy * ay.y }
  }

  private actorAt(q: Vec2): number | 'robot' | null {
    if (!this.cloth || this.fold) return null
    const local = this.rugLocal(q)
    for (let i = this.cats.length - 1; i >= 0; i--) {
      const cat = this.cats[i]?.cat
      if (!cat) continue
      const dx = local.x - cat.pos.x
      const dy = local.y - cat.pos.y
      const a = -cat.heading
      const rx = dx * Math.cos(a) - dy * Math.sin(a)
      const ry = dx * Math.sin(a) + dy * Math.cos(a)
      const L = cat.length
      if ((rx / (L * 0.4)) ** 2 + (ry / (L * 0.2)) ** 2 <= 1) return i
    }
    if (this.robot) {
      const dx = local.x - this.robot.pos.x
      const dy = local.y - this.robot.pos.y
      if (dx * dx + dy * dy <= (Robot.diameter * 0.45) ** 2) return 'robot'
    }
    return null
  }

  private catAt(q: Vec2): number | null {
    const actor = this.actorAt(q)
    return typeof actor === 'number' ? actor : null
  }

  private robotAt(q: Vec2): boolean {
    return this.actorAt(q) === 'robot'
  }
}

function paramsFrom(base: ClothParams, tuning: TuningDTO): ClothParams {
  const params = new ClothParams()
  params.gravity = tuning.gravity
  params.substeps = base.substeps
  params.drag = base.drag
  params.floorFriction = tuning.floorFriction
  params.moveRigidity = tuning.moveRigidity
  params.dragFriction = tuning.dragFriction
  params.iterations = base.iterations
  params.timeScale = tuning.timeScale
  params.collisionScale = tuning.collisionScale
  params.lowerShare = base.lowerShare
  params.layerFriction = base.layerFriction
  params.thickness = base.thickness
  params.stretch = base.stretch
  params.shear = base.shear
  params.bend = tuning.bend
  params.grabLift = tuning.grabLift
  params.grabFollow = tuning.grabFollow
  params.maxStep = base.maxStep
  return params
}

function toDTO(p: RugPlacement): PlacementDTO {
  return {
    center: { x: p.center.x, y: p.center.y },
    angle: p.angle,
    size: { x: p.size.x, y: p.size.y }
  }
}

function fromDTO(p: PlacementDTO): RugPlacement {
  return new RugPlacement(p.center, p.angle, p.size)
}

function resized(p: RugPlacement, k: number, q: Vec2, maxW: number): RugPlacement {
  const opposite = p.corners()[(k + 2) % 4]
  if (!opposite) return p
  const sx = k === 1 || k === 2 ? 1 : -1
  const sy = k >= 2 ? 1 : -1
  const ax = p.axisX()
  const ay = p.axisY()
  const dx = q.x - opposite.x
  const dy = q.y - opposite.y
  const lx = (dx * ax.x + dy * ax.y) * sx
  const ly = (dx * ay.x + dy * ay.y) * sy
  const s = Math.min(Math.max(Math.max(lx / p.size.x, ly / p.size.y), 160 / p.size.x), maxW / p.size.x)
  const size = { x: p.size.x * s, y: p.size.y * s }
  return new RugPlacement(
    {
      x: opposite.x + ax.x * (sx * size.x * 0.5) + ay.x * (sy * size.y * 0.5),
      y: opposite.y + ax.y * (sx * size.x * 0.5) + ay.y * (sy * size.y * 0.5)
    },
    p.angle,
    size
  )
}
