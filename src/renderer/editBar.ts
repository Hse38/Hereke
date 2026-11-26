import type { PatternInfo } from '../shared/state'

export class EditBar {
  private readonly swatches: HTMLElement
  private readonly addButton: HTMLButtonElement
  private readonly trashButton: HTMLButtonElement
  private readonly buttons: HTMLButtonElement[] = []
  private ids: string[] = []
  private deleteLabel = '×'

  constructor(
    private readonly root: HTMLElement,
    private readonly onPick: (id: string) => void,
    private readonly onDelete: (id: string) => void,
    private readonly onAdd: () => void,
    private readonly onTrash: () => void
  ) {
    this.root.className = 'toolbar'
    this.swatches = document.createElement('div')
    this.swatches.className = 'swatches'
    this.addButton = document.createElement('button')
    this.addButton.type = 'button'
    this.addButton.className = 'add'
    this.addButton.textContent = '+'
    this.addButton.addEventListener('click', () => this.onAdd())
    const sep = document.createElement('span')
    sep.className = 'sep'
    this.trashButton = document.createElement('button')
    this.trashButton.type = 'button'
    this.trashButton.className = 'trash'
    this.trashButton.innerHTML =
      '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2zm1 6h2v9h-2V9zm4 0h2v9h-2V9zM7 9h2v9H7V9z"/></svg>'
    this.trashButton.addEventListener('click', () => this.onTrash())
    this.root.append(this.swatches, this.addButton, sep, this.trashButton)
  }

  setLabels(add: string, trash: string, remove: string): void {
    this.addButton.title = add
    this.trashButton.title = trash
    this.deleteLabel = remove
  }

  setPatterns(items: PatternInfo[], selected: string): void {
    this.swatches.replaceChildren()
    this.buttons.length = 0
    this.ids = []
    for (const item of items) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'swatch'
      button.title = item.title
      button.style.backgroundImage = `url(${JSON.stringify(item.url)})`
      button.addEventListener('click', () => this.onPick(item.id))
      if (item.removable) {
        const x = document.createElement('span')
        x.className = 'x'
        x.title = this.deleteLabel
        x.textContent = '×'
        x.addEventListener('click', (event) => {
          event.stopPropagation()
          this.onDelete(item.id)
        })
        button.append(x)
      }
      this.swatches.append(button)
      this.buttons.push(button)
      this.ids.push(item.id)
    }
    this.select(selected)
  }

  select(id: string): void {
    for (let i = 0; i < this.buttons.length; i++) {
      this.buttons[i]?.classList.toggle('on', this.ids[i] === id)
    }
  }

  show(on: boolean): void {
    this.root.hidden = !on
  }

  place(centerX: number, top: number): void {
    const width = this.root.offsetWidth
    this.root.style.left = `${centerX - width / 2}px`
    this.root.style.top = `${top}px`
  }

  hit(x: number, y: number): boolean {
    if (this.root.hidden) return false
    const rect = this.root.getBoundingClientRect()
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  }
}
