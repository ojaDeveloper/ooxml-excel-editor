/**
 * 任务窗格(视图选项卡「任务窗格」;框架无关 DOM,三壳共用)。1.16.0
 * 右停靠面板(同透视字段面板停靠风格):工作表列表(高亮当前)+ 当前选区统计 + 视图开关镜像。
 * 随选区/视图变化 `refresh()` 重拉数据(带签名去重,避免每帧重排)。
 */
export interface TaskPaneData {
  sheets: string[]
  activeSheet: number
  selectionRef: string
  count: number
  numCount: number
  sum: number
  average: number
  formulaBar: boolean
  headers: boolean
  gridlines: boolean
}
export interface TaskPaneOptions {
  getData: () => TaskPaneData
  onToggle: (key: 'formulaBar' | 'headers' | 'gridlines') => void
  onClose: () => void
}

function esc(s: string): string { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string) }
function num(n: number): string { return Number.isInteger(n) ? String(n) : n.toFixed(2) }

export class TaskPaneHost {
  private el: HTMLElement | null = null
  private opts: TaskPaneOptions | null = null
  private sig = ''

  isOpen(): boolean { return this.el !== null }

  show(opts: TaskPaneOptions): void {
    if (typeof document === 'undefined') return
    this.close(false)
    this.opts = opts
    const panel = document.createElement('div')
    panel.className = 'ooxml-taskpane'
    panel.style.cssText = "position:fixed;right:0;top:0;bottom:0;width:280px;z-index:9998;background:#f5f7fa;border-left:1px solid #cfd6df;box-shadow:-4px 0 16px rgba(15,23,42,.10);font:13px/1.5 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329;box-sizing:border-box;overflow:auto;"
    document.body.appendChild(panel)
    this.el = panel
    this.sig = ''
    this.renderInto()
  }

  /** 重拉数据重渲(签名相同则跳过,避免每帧重排)。 */
  refresh(): void {
    if (this.el) this.renderInto()
  }

  private renderInto(): void {
    const panel = this.el
    const opts = this.opts
    if (!panel || !opts) return
    const d = opts.getData()
    const sig = JSON.stringify(d)
    if (sig === this.sig) return
    this.sig = sig

    const sheetList = d.sheets.map((name, i) =>
      `<div style="padding:5px 10px;border-radius:5px;${i === d.activeSheet ? 'background:#217346;color:#fff;font-weight:600' : 'color:#1f2329'}">${esc(name)}</div>`).join('')
    const toggle = (key: string, label: string, on: boolean) =>
      `<label style="display:flex;align-items:center;gap:8px;padding:5px 0;cursor:pointer"><input type="checkbox" data-toggle="${key}"${on ? ' checked' : ''}> ${label}</label>`
    const statRow = (k: string, v: string) => `<div style="display:flex;justify-content:space-between;padding:3px 0"><span style="color:#667085">${k}</span><span>${esc(v)}</span></div>`

    panel.innerHTML =
      `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #e4e9f0;background:#fff"><strong style="font-size:14px">任务窗格</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
      `<div style="padding:12px 14px">` +
        `<div style="font-weight:600;margin-bottom:6px;color:#344054">工作表</div>` +
        `<div style="display:flex;flex-direction:column;gap:2px;margin-bottom:14px">${sheetList}</div>` +
        `<div style="font-weight:600;margin-bottom:6px;color:#344054">当前选区</div>` +
        statRow('区域', d.selectionRef) +
        statRow('计数', String(d.count)) +
        (d.numCount > 0 ? statRow('求和', num(d.sum)) + statRow('平均值', num(d.average)) : '') +
        `<div style="font-weight:600;margin:14px 0 4px;color:#344054">显示</div>` +
        toggle('formulaBar', '编辑栏', d.formulaBar) +
        toggle('headers', '行号列标', d.headers) +
        toggle('gridlines', '网格线', d.gridlines) +
      `</div>`

    panel.querySelector('[data-close]')?.addEventListener('click', () => this.close(true))
    panel.querySelectorAll('[data-toggle]').forEach((cb) => cb.addEventListener('change', () => {
      opts.onToggle((cb as HTMLElement).dataset.toggle as 'formulaBar' | 'headers' | 'gridlines')
    }))
  }

  close(notify = true): void {
    const had = this.el
    this.el?.remove(); this.el = null
    if (had && notify) this.opts?.onClose()
  }
  dispose(): void { this.close(false); this.opts = null }
}
