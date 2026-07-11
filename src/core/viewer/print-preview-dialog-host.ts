/**
 * 打印预览对话框(框架无关 DOM)—— 全屏浮层展示分页后的每页 canvas + 页导航 + 打印/关闭。
 * 页图由 exporter.buildPrintPages() 生成(与实际打印同一合成/分页管线,所见即所得)。
 * 仿 LightboxHost 的 body 级浮层范式;三壳共用。
 */

export interface PrintPreviewData {
  /** 各表的分页页图(每页一个 canvas) */
  sheets: { sheetName: string; pages: HTMLCanvasElement[] }[]
  /** 点「打印」回调(通常 = controller.print(同 opts)) */
  onPrint: () => void
}

export class PrintPreviewDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private stage: HTMLElement | null = null
  private label: HTMLElement | null = null
  /** 拍平成「表名 + 页 canvas」序列,跨表连续翻页 */
  private flat: { sheetName: string; canvas: HTMLCanvasElement }[] = []
  private idx = 0

  isOpen(): boolean {
    return this.el !== null
  }

  show(data: PrintPreviewData): void {
    if (typeof document === 'undefined') return
    this.close()
    this.flat = data.sheets.flatMap((s) => s.pages.map((canvas) => ({ sheetName: s.sheetName, canvas })))
    if (!this.flat.length) return
    this.idx = 0

    const mask = document.createElement('div')
    mask.className = 'ooxml-print-preview'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.62);display:flex;flex-direction:column;'

    const bar = document.createElement('div')
    bar.style.cssText = 'flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:9px 16px;background:#2b2f33;color:#fff;'
    const printBtn = mkBtn('🖨 打印')
    printBtn.setAttribute('data-print', '')
    printBtn.addEventListener('click', () => data.onPrint())
    const prev = mkBtn('‹ 上一页')
    const next = mkBtn('下一页 ›')
    const label = document.createElement('span')
    label.style.cssText = "font:13px/1.4 -apple-system,'Segoe UI',sans-serif;min-width:130px;text-align:center;opacity:.92"
    this.label = label
    prev.addEventListener('click', () => this.go(-1))
    next.addEventListener('click', () => this.go(1))
    const spacer = document.createElement('div')
    spacer.style.flex = '1'
    const closeBtn = mkBtn('✕ 关闭')
    closeBtn.setAttribute('data-close', '')
    closeBtn.addEventListener('click', () => this.close())
    bar.append(printBtn, prev, label, next, spacer, closeBtn)

    const stage = document.createElement('div')
    stage.className = 'ooxml-print-preview-stage'
    stage.style.cssText = 'flex:1;overflow:auto;display:flex;align-items:flex-start;justify-content:center;padding:22px;'
    this.stage = stage

    mask.append(bar, stage)
    document.body.appendChild(mask)
    this.el = mask
    this.render()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') this.close()
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); this.go(1) }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); this.go(-1) }
    }
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => document.removeEventListener('keydown', onKey, true)
  }

  private go(d: number): void {
    this.idx = Math.max(0, Math.min(this.flat.length - 1, this.idx + d))
    this.render()
  }

  private render(): void {
    if (!this.stage) return
    const cur = this.flat[this.idx]
    this.stage.innerHTML = ''
    cur.canvas.style.cssText = 'max-width:100%;height:auto;background:#fff;box-shadow:0 4px 24px rgba(0,0,0,.4);'
    this.stage.appendChild(cur.canvas)
    if (this.label) this.label.textContent = `${cur.sheetName} · 第 ${this.idx + 1} / ${this.flat.length} 页`
  }

  close(): void {
    this.cleanup?.()
    this.cleanup = null
    this.el?.remove()
    this.el = null
    this.stage = null
    this.label = null
    this.flat = []
  }
  dispose(): void {
    this.close()
  }
}

function mkBtn(text: string): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = text
  b.style.cssText =
    'padding:6px 12px;border:none;border-radius:6px;background:rgba(255,255,255,.92);color:#1f2329;' +
    "font:13px/1.4 -apple-system,'Segoe UI',sans-serif;cursor:pointer;"
  return b
}
