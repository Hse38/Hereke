import { blurFs, blurVs } from './shaders'

/** Ayrılabilir gauss. sigma 5, yarıçap 15. Yatay sonra dikey. */
export function gaussianKernel(sigma = 5, radius = 15): Float32Array {
  const w = new Float32Array(radius * 2 + 1)
  let sum = 0
  for (let i = -radius; i <= radius; i++) {
    const v = Math.exp(-0.5 * (i / sigma) * (i / sigma))
    w[i + radius] = v
    sum += v
  }
  for (let i = 0; i < w.length; i++) w[i] /= sum
  return w
}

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

export class SeparableBlur {
  private readonly program: WebGLProgram
  private readonly kernel: Float32Array
  private readonly dirLoc: WebGLUniformLocation
  private readonly kernelLoc: WebGLUniformLocation

  constructor(gl: WebGL2RenderingContext) {
    const vs = compile(gl, gl.VERTEX_SHADER, blurVs)
    const fs = compile(gl, gl.FRAGMENT_SHADER, blurFs)
    const program = gl.createProgram()
    if (!program) throw new Error('program oluşturulamadı')
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? 'blur link')
    }
    this.program = program
    this.kernel = gaussianKernel()
    const dir = gl.getUniformLocation(program, 'dir')
    const kernel = gl.getUniformLocation(program, 'kernel[0]')
    if (!dir || !kernel) throw new Error('blur uniform yok')
    this.dirLoc = dir
    this.kernelLoc = kernel
  }

  /** src → tmp yatay, tmp → src dikey. İkisi de aynı boyutta. */
  apply(
    gl: WebGL2RenderingContext,
    src: WebGLTexture,
    tmp: WebGLTexture,
    srcFbo: WebGLFramebuffer,
    tmpFbo: WebGLFramebuffer,
    width: number,
    height: number,
    emptyVao: WebGLVertexArrayObject
  ): void {
    gl.useProgram(this.program)
    gl.bindVertexArray(emptyVao)
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    gl.uniform1fv(this.kernelLoc, this.kernel)
    gl.viewport(0, 0, width, height)
    gl.activeTexture(gl.TEXTURE0)
    this.pass(gl, src, tmpFbo, 1 / width, 0)
    this.pass(gl, tmp, srcFbo, 0, 1 / height)
  }

  private pass(gl: WebGL2RenderingContext, tex: WebGLTexture, fbo: WebGLFramebuffer, dx: number, dy: number): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform2f(this.dirLoc, dx, dy)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}
