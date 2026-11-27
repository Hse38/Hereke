import { Cloth } from '../../sim/cloth'
import { RenderMesh } from '../../sim/renderMesh'
import type { SpritePose } from '../../shared/state'
import { cameraHeight } from '../camera'
import { SeparableBlur } from './blur'
import { compositeFs, fullVs, rugFs, rugVs, shadowFs, shadowVs, spriteFs, spriteVs, uniformFloats } from './shaders'
import { makeRobotTexture } from './textures'

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('shader oluşturulamadı')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? ''
    gl.deleteShader(shader)
    throw new Error(log)
  }
  return shader
}

function link(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc)
  const program = gl.createProgram()
  if (!program) throw new Error('program oluşturulamadı')
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'link')
  }
  const block = gl.getUniformBlockIndex(program, 'U')
  if (block !== gl.INVALID_INDEX) {
    gl.uniformBlockBinding(program, block, 0)
    assertStd140(gl, program)
  }
  return program
}

const std140 = [
  ['view', 0],
  ['cam', 8],
  ['rugSize', 16],
  ['shadowOffset', 24],
  ['shadowLift', 32],
  ['shadowAlpha', 36],
  ['cornerRadius', 40],
  ['origin', 48]
] as const

function assertStd140(gl: WebGL2RenderingContext, program: WebGLProgram): void {
  const names = std140.map((e) => e[0])
  const indices = gl.getUniformIndices(program, names as unknown as string[])
  if (!indices) throw new Error('U bloğu okunamadı')
  const active: number[] = []
  for (let i = 0; i < indices.length; i++) {
    const ix = indices[i]
    if (ix === undefined || ix === gl.INVALID_INDEX) throw new Error(`U.${names[i]} sürücüde yok`)
    active.push(ix)
  }
  const offsets = gl.getActiveUniforms(program, active, gl.UNIFORM_OFFSET)
  if (!offsets) throw new Error('U ofseti okunamadı')
  for (let i = 0; i < std140.length; i++) {
    const want = std140[i]?.[1]
    if (offsets[i] !== want) throw new Error(`U.${names[i]} ofset ${offsets[i]}, beklenen ${want}`)
  }
}

interface Mask {
  tex: WebGLTexture
  fbo: WebGLFramebuffer
}

function makeMask(gl: WebGL2RenderingContext, w: number, h: number): Mask {
  const tex = gl.createTexture()
  const fbo = gl.createFramebuffer()
  if (!tex || !fbo) throw new Error('maske oluşturulamadı')
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, null)
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('gölge maskesi framebuffer hazır değil')
    }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  return { tex, fbo }
}

/** WebGL2 çizim. Geçiş sırası: gölge maskesi, gauss, composite, halı. */
export class RugRenderer {
  readonly gl: WebGL2RenderingContext
  pattern: WebGLTexture | null = null
  private readonly rugProg: WebGLProgram
  private readonly shadowProg: WebGLProgram
  private readonly compProg: WebGLProgram
  private readonly blur: SeparableBlur
  private readonly ubo: WebGLBuffer
  private readonly uniforms = new Float32Array(uniformFloats)
  private readonly vao: WebGLVertexArrayObject
  private readonly vbo: WebGLBuffer
  private readonly emptyVao: WebGLVertexArrayObject
  private vertData = new Float32Array(0)
  private vertCount = 0
  private mesh: RenderMesh | null = null
  private meshCloth: Cloth | null = null
  private maskA: Mask | null = null
  private maskB: Mask | null = null
  private maskW = 0
  private maskH = 0
  cats: WebGLTexture[][] | null = null
  private readonly spriteProg: WebGLProgram
  private readonly spriteVao: WebGLVertexArrayObject
  private readonly spriteVbo: WebGLBuffer
  private readonly spriteBuf = new Float32Array(30)
  private readonly shadeLoc: WebGLUniformLocation
  private readonly robotTex: WebGLTexture
  private readonly catBodies = [0.859375, 0.8671875, 0.8671875, 0.8880208333333334]

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: true,
      stencil: false
    })
    if (!gl) throw new Error('WebGL2 yok')
    this.gl = gl
    this.rugProg = link(gl, rugVs, rugFs)
    this.shadowProg = link(gl, shadowVs, shadowFs)
    this.compProg = link(gl, fullVs, compositeFs)
    this.blur = new SeparableBlur(gl)
    const ubo = gl.createBuffer()
    const vao = gl.createVertexArray()
    const vbo = gl.createBuffer()
    const empty = gl.createVertexArray()
    if (!ubo || !vao || !vbo || !empty) throw new Error('GL nesnesi oluşturulamadı')
    this.ubo = ubo
    this.vao = vao
    this.vbo = vbo
    this.emptyVao = empty
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo)
    gl.bufferData(gl.UNIFORM_BUFFER, this.uniforms.byteLength, gl.DYNAMIC_DRAW)
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo)
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24)
    gl.bindVertexArray(null)
    this.spriteProg = link(gl, spriteVs, spriteFs)
    const spriteVao = gl.createVertexArray()
    const spriteVbo = gl.createBuffer()
    const shade = gl.getUniformLocation(this.spriteProg, 'shade')
    if (!spriteVao || !spriteVbo || !shade) throw new Error('sprite oluşturulamadı')
    this.spriteVao = spriteVao
    this.spriteVbo = spriteVbo
    this.shadeLoc = shade
    gl.bindVertexArray(spriteVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteVbo)
    gl.bufferData(gl.ARRAY_BUFFER, this.spriteBuf.byteLength, gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12)
    gl.bindVertexArray(null)
    this.robotTex = makeRobotTexture(gl)
    gl.clearColor(0, 0, 0, 0)
    gl.clearDepth(1)
  }

  invalidateMasks(): void {
    this.maskW = 0
    this.maskH = 0
  }

  draw(opts: {
    cloth: Cloth
    viewW: number
    viewH: number
    originX: number
    originY: number
    pixelW: number
    pixelH: number
    rebuild: boolean
    sideThickness: number
    shadowAlpha: number
    cornerRadius: number
    sprites: SpritePose[]
  }): void {
    const gl = this.gl
    if (!this.pattern) {
      this.clearMain(opts.pixelW, opts.pixelH)
      return
    }
    if (opts.rebuild || this.mesh === null || this.meshCloth !== opts.cloth) {
      if (this.mesh === null || this.meshCloth !== opts.cloth) {
        this.mesh = new RenderMesh(opts.cloth)
        this.meshCloth = opts.cloth
      }
      this.mesh.thickness = opts.sideThickness
      this.mesh.cornerRadius = opts.cornerRadius
      this.mesh.update(opts.cloth)
      this.uploadMesh(this.mesh)
    }
    this.pack(opts.viewW, opts.viewH, opts.cloth.restSize.x, opts.cloth.restSize.y, opts.originX, opts.originY, opts.shadowAlpha, opts.cornerRadius)
    this.ensureMasks(opts.pixelW, opts.pixelH)
    const maskA = this.maskA
    const maskB = this.maskB
    if (!maskA || !maskB || !this.mesh) return

    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo)
    gl.bindFramebuffer(gl.FRAMEBUFFER, maskA.fbo)
    gl.viewport(0, 0, this.maskW, this.maskH)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(this.shadowProg)
    gl.bindVertexArray(this.vao)
    gl.drawArrays(gl.TRIANGLES, 0, this.vertCount)
    this.blur.apply(gl, maskA.tex, maskB.tex, maskA.fbo, maskB.fbo, this.maskW, this.maskH, this.emptyVao)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, opts.pixelW, opts.pixelH)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(this.compProg)
    gl.bindVertexArray(this.emptyVao)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, maskA.tex)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.disable(gl.BLEND)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LESS)
    gl.depthMask(true)
    gl.useProgram(this.rugProg)
    gl.bindVertexArray(this.vao)
    gl.bindTexture(gl.TEXTURE_2D, this.pattern)
    gl.drawArrays(gl.TRIANGLES, 0, this.vertCount)
    this.drawSprites(opts.sprites, opts.cloth)
  }

  private drawSprites(sprites: SpritePose[], cloth: Cloth): void {
    const mesh = this.mesh
    if (!mesh || sprites.length === 0) return
    const gl = this.gl
    const placement = cloth.fittedPlacement()
    const size = cloth.restSize
    gl.disable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(this.spriteProg)
    gl.bindVertexArray(this.spriteVao)
    gl.activeTexture(gl.TEXTURE0)
    for (const sprite of sprites) {
      const robot = sprite.kind === 4
      const sheet = robot ? null : this.cats?.[sprite.kind]
      const tex = robot ? this.robotTex : sheet?.[sprite.anim] ?? sheet?.[0]
      if (!tex) continue
      const u = sprite.x / size.x + 0.5
      const v = sprite.y / size.y + 0.5
      const hit = mesh.sample(u, v)
      let cx = hit.pos.x
      let cy = hit.pos.y
      let cz = hit.pos.z
      let nx = hit.nrm.x
      let ny = hit.nrm.y
      let nz = hit.nrm.z
      let scale = 1
      if (sprite.lifted) {
        const xy = placement.point(u, v)
        cx = xy.x
        cy = xy.y
        cz += 35
        nx = 0
        ny = 0
        nz = 1
        scale = 1.12
      }
      const body = this.catBodies[sprite.kind] ?? 0.86
      const w = robot ? 120 * scale : (180 / body) * scale
      const h = robot ? w : w * (128 / 192)
      const a = placement.angle + sprite.heading
      const ax = this.onPlane(Math.cos(a), Math.sin(a), 0, nx, ny, nz)
      const ay = this.onPlane(-Math.sin(a), Math.cos(a), 0, nx, ny, nz)
      const col = sprite.frame % 4
      const row = Math.trunc(sprite.frame / 4)
      const corner = (sx: number, sy: number, offX: number, offY: number, offZ: number) => {
        const px = cx + nx * 2 + ax[0] * ((sx * w) / 2) + ay[0] * ((sy * h) / 2) + offX
        const py = cy + ny * 2 + ax[1] * ((sx * w) / 2) + ay[1] * ((sy * h) / 2) + offY
        const pz = cz + nz * 2 + ax[2] * ((sx * w) / 2) + ay[2] * ((sy * h) / 2) + offZ
        const uu = robot ? (sx + 1) / 2 : (col + (sx + 1) / 2) / 4
        const metalV = robot ? (1 - sy) / 2 : (row + (1 - sy) / 2) / 4
        return [px, py, pz, uu, 1 - metalV] as const
      }
      const quad: ReadonlyArray<readonly [number, number, number, number, number]> = [
        corner(-1, -1, 0, 0, 0),
        corner(1, -1, 0, 0, 0),
        corner(1, 1, 0, 0, 0),
        corner(-1, -1, 0, 0, 0),
        corner(1, 1, 0, 0, 0),
        corner(-1, 1, 0, 0, 0)
      ]
      const shadow = sprite.lifted ? [10, -14, -36] : [2, -3, -1]
      gl.bindTexture(gl.TEXTURE_2D, tex)
      this.stamp(quad, shadow[0], shadow[1], shadow[2])
      gl.uniform1f(this.shadeLoc, sprite.lifted ? -0.18 : -0.28)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
      this.stamp(quad, 0, 0, 0)
      gl.uniform1f(this.shadeLoc, 1)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    }
    gl.disable(gl.BLEND)
  }

  private stamp(
    quad: ReadonlyArray<readonly [number, number, number, number, number]>,
    ox: number,
    oy: number,
    oz: number
  ): void {
    const dst = this.spriteBuf
    let o = 0
    for (const p of quad) {
      dst[o++] = p[0] + ox
      dst[o++] = p[1] + oy
      dst[o++] = p[2] + oz
      dst[o++] = p[3]
      dst[o++] = p[4]
    }
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteVbo)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dst)
  }

  private onPlane(vx: number, vy: number, vz: number, nx: number, ny: number, nz: number): [number, number, number] {
    const d = vx * nx + vy * ny + vz * nz
    const x = vx - nx * d
    const y = vy - ny * d
    const z = vz - nz * d
    const len = Math.hypot(x, y, z) || 1
    return [x / len, y / len, z / len]
  }

  clear(pixelW: number, pixelH: number): void {
    this.clearMain(pixelW, pixelH)
  }

  private clearMain(pixelW: number, pixelH: number): void {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, pixelW, pixelH)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
  }

  private pack(
    viewW: number,
    viewH: number,
    rugW: number,
    rugH: number,
    originX: number,
    originY: number,
    shadowAlpha: number,
    cornerRadius: number
  ): void {
    const u = this.uniforms
    u[0] = viewW
    u[1] = viewH
    u[2] = cameraHeight
    u[4] = rugW
    u[5] = rugH
    u[6] = 1.5
    u[7] = -3
    u[8] = 1
    u[9] = shadowAlpha
    u[10] = cornerRadius
    u[12] = originX
    u[13] = originY
    const gl = this.gl
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo)
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, u)
  }

  private ensureMasks(pixelW: number, pixelH: number): void {
    const w = Math.max(1, pixelW >> 1)
    const h = Math.max(1, pixelH >> 1)
    if (this.maskA && this.maskB && w === this.maskW && h === this.maskH) return
    const gl = this.gl
    if (this.maskA) {
      gl.deleteTexture(this.maskA.tex)
      gl.deleteFramebuffer(this.maskA.fbo)
    }
    if (this.maskB) {
      gl.deleteTexture(this.maskB.tex)
      gl.deleteFramebuffer(this.maskB.fbo)
    }
    this.maskW = w
    this.maskH = h
    this.maskA = makeMask(gl, w, h)
    this.maskB = makeMask(gl, w, h)
  }

  private uploadMesh(mesh: RenderMesh): void {
    const idx = mesh.indices
    const side = mesh.sideCount
    const count = idx.length + side
    if (this.vertData.length < count * 8) this.vertData = new Float32Array(count * 8)
    const dst = this.vertData
    const pos = mesh.pos
    const nrm = mesh.normals
    const uv = mesh.uv
    let o = 0
    for (let t = 0; t < idx.length; t++) {
      const k = idx[t] ?? 0
      const p = k * 3
      const q = k * 2
      dst[o++] = pos[p] ?? 0
      dst[o++] = pos[p + 1] ?? 0
      dst[o++] = pos[p + 2] ?? 0
      dst[o++] = nrm[p] ?? 0
      dst[o++] = nrm[p + 1] ?? 0
      dst[o++] = nrm[p + 2] ?? 0
      dst[o++] = uv[q] ?? 0
      dst[o++] = uv[q + 1] ?? 0
    }
    for (let s = 0; s < side; s++) {
      const p = s * 3
      const q = s * 2
      dst[o++] = mesh.sidePos[p] ?? 0
      dst[o++] = mesh.sidePos[p + 1] ?? 0
      dst[o++] = mesh.sidePos[p + 2] ?? 0
      dst[o++] = mesh.sideNrm[p] ?? 0
      dst[o++] = mesh.sideNrm[p + 1] ?? 0
      dst[o++] = mesh.sideNrm[p + 2] ?? 0
      dst[o++] = mesh.sideUv[q] ?? 0
      dst[o++] = mesh.sideUv[q + 1] ?? 0
    }
    this.vertCount = count
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo)
    gl.bufferData(gl.ARRAY_BUFFER, dst.subarray(0, count * 8), gl.DYNAMIC_DRAW)
  }
}
