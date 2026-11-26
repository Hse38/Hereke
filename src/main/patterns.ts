import { copyFileSync, existsSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, basename, extname } from 'node:path'
import { app, nativeImage } from 'electron'
import { patternTitle, type Locale } from '../shared/i18n'
import type { PatternInfo } from '../shared/state'

const builtin = [
  'yahyali',
  'islam-yesili',
  'kayseri',
  'osmanli-kirmizisi',
  'selcuklu-mavi-1',
  'selcuklu-mavi-2',
  'osmanli-tipi-1',
  'osmanli-tipi-2',
  'selcuklu-mavi-3',
  'anadolu'
]

const extensions = new Set(['.png', '.jpg', '.jpeg', '.webp'])
const maxEdge = 2048

export const defaultPattern = 'yahyali'

export function isBuiltinPattern(id: string): boolean {
  return builtin.includes(id)
}

export function userPatternDir(): string {
  const dir = join(app.getPath('userData'), 'patterns')
  mkdirSync(dir, { recursive: true })
  return dir
}

export function listPatterns(locale: Locale): PatternInfo[] {
  const built: PatternInfo[] = builtin.map((id) => ({
    id,
    title: patternTitle(locale, id),
    url: `patterns/${id}.png`,
    removable: false
  }))
  const user: PatternInfo[] = []
  let names: string[] = []
  try {
    names = readdirSync(userPatternDir())
  } catch (err) {
    console.error('desen klasörü okunamadı', err)
  }
  names.sort((a, b) => a.localeCompare(b))
  for (const name of names) {
    const ext = extname(name).toLowerCase()
    if (!extensions.has(ext)) continue
    const stem = basename(name, extname(name))
    if (stem.includes('..') || stem.includes('/') || stem.includes('\\')) continue
    user.push({
      id: `local:${stem}`,
      title: patternTitle(locale, stem),
      url: `rug://pattern/${encodeURIComponent(stem)}`,
      removable: true
    })
  }
  return built.concat(user)
}

export function userPatternFile(stem: string): string | null {
  if (!stem || stem.includes('..') || stem.includes('/') || stem.includes('\\')) return null
  const dir = userPatternDir()
  for (const ext of extensions) {
    const file = join(dir, stem + ext)
    if (existsSync(file)) return file
  }
  return null
}

export function importPattern(src: string): PatternInfo | null {
  const ext = extname(src).toLowerCase()
  if (!extensions.has(ext)) return null
  const dir = userPatternDir()
  const stem = basename(src, extname(src)).replace(/[\\/]/g, '') || 'pattern'
  let destStem = stem
  let n = 2
  const taken = (name: string) => {
    for (const extName of extensions) if (existsSync(join(dir, name + extName))) return true
    return false
  }
  while (taken(destStem)) {
    destStem = `${stem} ${n}`
    n++
  }
  const dest = join(dir, `${destStem}.png`)
  try {
    const image = nativeImage.createFromPath(src)
    const size = image.getSize()
    if (size.width > maxEdge || size.height > maxEdge) {
      const scale = maxEdge / Math.max(size.width, size.height)
      const resized = image.resize({
        width: Math.max(1, Math.round(size.width * scale)),
        height: Math.max(1, Math.round(size.height * scale)),
        quality: 'good'
      })
      writeFileSync(dest, resized.toPNG())
    } else if (ext === '.png') {
      copyFileSync(src, join(dir, `${destStem}${ext}`))
    } else {
      writeFileSync(dest, image.toPNG())
    }
  } catch (err) {
    console.error('desen kopyalanamadı', err)
    return null
  }
  return {
    id: `local:${destStem}`,
    title: destStem,
    url: `rug://pattern/${encodeURIComponent(destStem)}`,
    removable: true
  }
}

export function deleteUserPattern(id: string): boolean {
  if (!id.startsWith('local:')) return false
  const file = userPatternFile(id.slice('local:'.length))
  if (!file) return false
  try {
    unlinkSync(file)
    return true
  } catch (err) {
    console.error('desen silinemedi', err)
    return false
  }
}
