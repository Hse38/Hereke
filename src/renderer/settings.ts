import './settings.css'
import { catCountMax, type Features } from '../shared/features'
import { t, type Locale, type TextKey } from '../shared/i18n'
import type { RugCommand } from '../shared/state'
import { formatKnob, knobs, type TuningDTO } from '../shared/tuning'

const api = window.rug
if (!api) throw new Error('preload yok')

const title = document.querySelector('h1')
const form = document.querySelector('form')
const switches = document.querySelector('#switches')
const reset = document.querySelector('#reset')
const copy = document.querySelector('#copy')
if (!(title instanceof HTMLElement) || !(form instanceof HTMLFormElement) || !(switches instanceof HTMLFieldSetElement)) {
  throw new Error('ayar formu yok')
}
if (!(reset instanceof HTMLButtonElement) || !(copy instanceof HTMLButtonElement)) throw new Error('ayar düğmesi yok')

const inputs = new Map<keyof TuningDTO, HTMLInputElement>()
const outputs = new Map<keyof TuningDTO, HTMLOutputElement>()
const featureKeys = ['bumps', 'robot'] as const
const boxes = new Map<(typeof featureKeys)[number], HTMLInputElement>()
let catReadout: HTMLOutputElement | null = null
let catLess: HTMLButtonElement | null = null
let catMore: HTMLButtonElement | null = null
const sections: { id: string; title: TextKey; keys: (keyof TuningDTO)[] }[] = [
  {
    id: 'motion',
    title: 'motionTitle',
    keys: ['gravity', 'timeScale', 'floorFriction', 'moveRigidity', 'dragFriction', 'grabLift', 'grabFollow']
  },
  { id: 'cloth', title: 'clothTitle', keys: ['bend', 'collisionScale', 'columns', 'sideThickness'] },
  { id: 'look', title: 'lookTitle', keys: ['shadowAlpha', 'cornerRadius'] }
]
let locale: Locale = 'en'
let currentFeatures: Features = { bumps: true, cats: true, catCount: 4, robot: true }
let copyTimer = 0

function section(id: string): HTMLFieldSetElement {
  const field = document.getElementById(id)
  if (!(field instanceof HTMLFieldSetElement)) throw new Error('ayar bolumu yok')
  return field
}

function paintRange(input: HTMLInputElement): void {
  const min = Number(input.min)
  const max = Number(input.max)
  const value = Number(input.value)
  const pct = max === min ? 0 : ((value - min) / (max - min)) * 100
  input.style.setProperty('--pct', `${pct}%`)
}

function paint(tuning: TuningDTO): void {
  for (const knob of knobs) {
    const input = inputs.get(knob.key)
    const output = outputs.get(knob.key)
    if (!input || !output) continue
    input.value = String(tuning[knob.key])
    output.textContent = formatKnob(tuning[knob.key])
    paintRange(input)
  }
}

function read(): TuningDTO {
  const tuning = {} as TuningDTO
  for (const knob of knobs) {
    const input = inputs.get(knob.key)
    let value = input ? Number(input.value) : 0
    if (knob.integer) value = Math.round(value)
    tuning[knob.key] = value
  }
  return tuning
}

function send(rebuild: boolean): void {
  api?.setTuning(read(), rebuild)
}

const boot = await api.boot()
locale = boot.locale
document.documentElement.lang = locale
document.title = t(locale, 'settingsTitle')
title.textContent = t(locale, 'settingsTitle')
reset.textContent = t(locale, 'reset')
copy.textContent = t(locale, 'copy')
currentFeatures = boot.features

const switchLegend = switches.querySelector('legend')
if (!(switchLegend instanceof HTMLLegendElement)) throw new Error('ayar bolumu yok')
switchLegend.textContent = t(locale, 'featuresTitle')

const addSwitch = (key: (typeof featureKeys)[number]): void => {
  const row = document.createElement('label')
  row.className = 'switch'
  const copyBlock = document.createElement('span')
  const name = document.createElement('span')
  name.className = 'name'
  name.id = `name-${key}`
  name.textContent = t(locale, key)
  const hint = document.createElement('span')
  hint.className = 'hint'
  hint.id = `hint-${key}`
  hint.textContent = t(locale, `${key}Hint`)
  copyBlock.append(name, hint)
  const control = document.createElement('span')
  control.className = 'control'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.role = 'switch'
  input.setAttribute('aria-labelledby', name.id)
  input.setAttribute('aria-describedby', hint.id)
  input.checked = currentFeatures[key]
  input.addEventListener('change', () => {
    currentFeatures = { ...currentFeatures, [key]: input.checked }
    api.setFeatures(currentFeatures)
  })
  const track = document.createElement('span')
  track.className = 'track'
  track.setAttribute('aria-hidden', 'true')
  control.append(input, track)
  row.append(copyBlock, control)
  switches.append(row)
  boxes.set(key, input)
}

const catCountNow = (): number => {
  const count = currentFeatures.catCount
  return typeof count === 'number' && Number.isFinite(count) ? count : 0
}

const paintCats = (): void => {
  if (!catReadout || !catLess || !catMore) return
  const count = catCountNow()
  catReadout.textContent = count === 0 ? t(locale, 'none') : String(count)
  catLess.disabled = count <= 0
  catMore.disabled = count >= catCountMax
}

const setCatCount = (next: number): void => {
  const catCount = Math.min(catCountMax, Math.max(0, Math.round(next)))
  currentFeatures = { ...currentFeatures, catCount, cats: catCount > 0 }
  paintCats()
  api.setFeatures(currentFeatures)
}

const addCatCount = (): void => {
  const row = document.createElement('div')
  row.className = 'switch'
  const copyBlock = document.createElement('span')
  const name = document.createElement('span')
  name.className = 'name'
  name.id = 'name-cats'
  name.textContent = t(locale, 'cats')
  const hint = document.createElement('span')
  hint.className = 'hint'
  hint.id = 'hint-cats'
  hint.textContent = t(locale, 'catsHint')
  copyBlock.append(name, hint)
  const stepper = document.createElement('span')
  stepper.className = 'stepper'
  stepper.setAttribute('role', 'group')
  stepper.setAttribute('aria-labelledby', name.id)
  const less = document.createElement('button')
  less.type = 'button'
  less.textContent = '−'
  less.setAttribute('aria-label', t(locale, 'fewerCats'))
  less.addEventListener('click', () => setCatCount(catCountNow() - 1))
  const output = document.createElement('output')
  output.id = 'cats-count'
  output.setAttribute('aria-live', 'polite')
  const more = document.createElement('button')
  more.type = 'button'
  more.textContent = '+'
  more.setAttribute('aria-label', t(locale, 'moreCats'))
  more.addEventListener('click', () => setCatCount(catCountNow() + 1))
  stepper.append(less, output, more)
  row.append(copyBlock, stepper)
  switches.append(row)
  catReadout = output
  catLess = less
  catMore = more
  paintCats()
}

addSwitch('bumps')
addCatCount()
addSwitch('robot')

for (const group of sections) {
  const field = section(group.id)
  const legend = field.querySelector('legend')
  if (!(legend instanceof HTMLLegendElement)) throw new Error('ayar bolumu yok')
  legend.textContent = t(locale, group.title)
  for (const key of group.keys) {
    const knob = knobs.find((item) => item.key === key)
    if (!knob) continue
    const row = document.createElement('div')
    row.className = 'row'
    const name = document.createElement('label')
    name.htmlFor = `knob-${knob.key}`
    name.textContent = t(locale, knob.key)
    const input = document.createElement('input')
    input.id = `knob-${knob.key}`
    input.type = 'range'
    input.min = String(knob.min)
    input.max = String(knob.max)
    input.step = knob.integer ? '1' : 'any'
    const output = document.createElement('output')
    output.setAttribute('for', input.id)
    input.addEventListener('input', () => {
      const value = knob.integer ? Math.round(Number(input.value)) : Number(input.value)
      output.textContent = formatKnob(value)
      paintRange(input)
      if (!knob.integer) send(false)
    })
    input.addEventListener('change', () => send(knob.integer === true))
    row.append(name, output, input)
    field.append(row)
    inputs.set(knob.key, input)
    outputs.set(knob.key, output)
  }
}
paint(boot.tuning)

reset.addEventListener('click', () => api.resetTuning())
copy.addEventListener('click', () => {
  api.copyTuning()
  copy.textContent = t(locale, 'copied')
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copy.textContent = t(locale, 'copy')
  }, 1400)
})

api.onCommand((cmd: RugCommand) => {
  if (cmd.type === 'tuning') paint(cmd.tuning)
  if (cmd.type === 'features') {
    currentFeatures = cmd.features
    for (const key of featureKeys) {
      const input = boxes.get(key)
      if (input) input.checked = cmd.features[key]
    }
    paintCats()
  }
})
