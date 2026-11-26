import './settings.css'
import { t, type Locale } from '../shared/i18n'
import type { RugCommand } from '../shared/state'
import { formatKnob, knobs, type TuningDTO } from '../shared/tuning'

const api = window.rug
if (!api) throw new Error('preload yok')

const title = document.querySelector('h1')
const form = document.querySelector('form')
const reset = document.querySelector('#reset')
const copy = document.querySelector('#copy')
if (!(title instanceof HTMLElement) || !(form instanceof HTMLFormElement)) throw new Error('ayar formu yok')
if (!(reset instanceof HTMLButtonElement) || !(copy instanceof HTMLButtonElement)) throw new Error('ayar düğmesi yok')

const inputs = new Map<keyof TuningDTO, HTMLInputElement>()
const outputs = new Map<keyof TuningDTO, HTMLOutputElement>()
let locale: Locale = 'en'

function paint(tuning: TuningDTO): void {
  for (const knob of knobs) {
    const input = inputs.get(knob.key)
    const output = outputs.get(knob.key)
    if (!input || !output) continue
    input.value = String(tuning[knob.key])
    output.textContent = formatKnob(tuning[knob.key])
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

for (const knob of knobs) {
  const row = document.createElement('label')
  row.className = 'row'
  const name = document.createElement('span')
  name.textContent = t(locale, knob.key)
  const input = document.createElement('input')
  input.type = 'range'
  input.min = String(knob.min)
  input.max = String(knob.max)
  input.step = knob.integer ? '1' : 'any'
  const output = document.createElement('output')
  input.addEventListener('input', () => {
    const value = knob.integer ? Math.round(Number(input.value)) : Number(input.value)
    output.textContent = formatKnob(value)
    if (!knob.integer) send(false)
  })
  input.addEventListener('change', () => send(knob.integer === true))
  row.append(name, input, output)
  form.append(row)
  inputs.set(knob.key, input)
  outputs.set(knob.key, output)
}
paint(boot.tuning)

reset.addEventListener('click', () => api.resetTuning())
copy.addEventListener('click', () => api.copyTuning())

api.onCommand((cmd: RugCommand) => {
  if (cmd.type === 'tuning') paint(cmd.tuning)
})
