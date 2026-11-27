function asset(path: string): string {
  const base = import.meta.env.BASE_URL
  if (base.endsWith('/')) return base + path
  return `${base}/${path}`
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(url))
    img.src = url
  })
}

function uploadTexture(gl: WebGL2RenderingContext, image: HTMLImageElement | HTMLCanvasElement, flipY = false): WebGLTexture {
  const tex = gl.createTexture()
  if (!tex) throw new Error('doku oluşturulamadı')
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY ? 1 : 0)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const ext = gl.getExtension('EXT_texture_filter_anisotropic')
  if (ext) {
    const max = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number
    gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max))
  }
  gl.generateMipmap(gl.TEXTURE_2D)
  return tex
}

export async function loadPattern(gl: WebGL2RenderingContext, file = 'patterns/yahyali.png'): Promise<WebGLTexture> {
  const img = await loadImage(file.includes('://') ? file : asset(file))
  return uploadTexture(gl, img)
}

const catNames = ['orange', 'calico', 'british', 'black']
const catAnims = ['walk', 'belly', 'scratch', 'lookup']

/** 4 kedi × 4 hareket. Her doku 4×4 kare. */
export async function loadCatSheets(gl: WebGL2RenderingContext): Promise<WebGLTexture[][]> {
  const sheets: WebGLTexture[][] = []
  for (const name of catNames) {
    const row: WebGLTexture[] = []
    for (const anim of catAnims) {
      const image = await loadImage(asset(`cats/${name}-${anim}.png`))
      row.push(uploadTexture(gl, image, true))
    }
    sheets.push(row)
  }
  return sheets
}

/** Üstten görünen yuvarlak robot süpürge. Ön taraf dokunun sağıdır. */
export function makeRobotTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('robot dokusu yok')
  ctx.clearRect(0, 0, 256, 256)
  ctx.beginPath()
  ctx.arc(128, 128, 118, 0, Math.PI * 2)
  ctx.fillStyle = '#2c3138'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(128, 128, 96, 0, Math.PI * 2)
  ctx.fillStyle = '#3e4652'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(128, 128, 34, 0, Math.PI * 2)
  ctx.fillStyle = '#1b1f25'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(168, 128, 10, 0, Math.PI * 2)
  ctx.fillStyle = '#7ddea0'
  ctx.fill()
  ctx.strokeStyle = '#c5ccd6'
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.arc(128, 128, 108, -0.7, 0.7)
  ctx.stroke()
  return uploadTexture(gl, canvas, true)
}
