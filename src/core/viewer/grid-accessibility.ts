let gridSequence = 0

/** One DOM cell mirrors the active Canvas cell, independently of sheet size. */
export class GridAccessibility {
  private readonly row: HTMLDivElement
  private readonly cell: HTMLDivElement

  constructor(private readonly grid: HTMLElement) {
    const doc = grid.ownerDocument
    this.row = doc.createElement('div')
    this.row.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none'
    this.row.setAttribute('role', 'row')
    this.cell = doc.createElement('div')
    this.cell.id = 'ooxml-active-cell-' + ++gridSequence
    this.cell.setAttribute('role', 'gridcell')
    this.row.append(this.cell)
    grid.prepend(this.row)
    grid.setAttribute('role', 'grid')
  }

  update(name: string, rows: number, cols: number, row: number, col: number, text: string, readonly: boolean): void {
    this.set(this.grid, 'aria-label', name)
    this.set(this.grid, 'aria-rowcount', String(Math.max(rows, row + 1)))
    this.set(this.grid, 'aria-colcount', String(Math.max(cols, col + 1)))
    this.set(this.row, 'aria-rowindex', String(row + 1))
    this.set(this.cell, 'aria-colindex', String(col + 1))
    this.set(this.cell, 'aria-readonly', String(readonly))
    const value = text || '空白'
    if (this.cell.textContent !== value) this.cell.textContent = value
    this.set(this.grid, 'aria-activedescendant', this.cell.id)
  }

  private set(el: HTMLElement, key: string, value: string): void {
    if (el.getAttribute(key) !== value) el.setAttribute(key, value)
  }

  dispose(): void {
    this.row.remove()
    for (const name of ['role', 'aria-label', 'aria-rowcount', 'aria-colcount', 'aria-activedescendant']) this.grid.removeAttribute(name)
  }
}
