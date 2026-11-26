import './style.css'
import { RugController } from './controller'

const canvas = document.querySelector('canvas')
const handles = document.querySelector('#handles')
const toolbar = document.querySelector('#toolbar')
const hint = document.querySelector('.hint')
if (!(canvas instanceof HTMLCanvasElement) || !(handles instanceof HTMLElement) || !(toolbar instanceof HTMLElement)) {
  throw new Error('tuval yok')
}

const app = new RugController(canvas, handles, toolbar)
app.start().catch((err: unknown) => {
  if (hint) hint.textContent = err instanceof Error ? err.message : String(err)
})
