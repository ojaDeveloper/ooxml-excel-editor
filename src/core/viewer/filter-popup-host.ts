/**
 * 自动筛选浮层(框架无关 DOM,三壳共用)。1.16.0 —— WPS 式分页签布局。
 * 顶部分页签:[按内容](值复选)/ [数字·文本·日期 筛选](条件)+ 清除筛选;上方 升序/降序。
 * 值列表长值**横向滚动**(不截断,对齐 WPS)。定位用视口坐标 position:fixed(挂 document.body)。
 * 整体取代原来三壳各自的筛选浮层(消除三壳漂移 + 补齐 Vue2)。
 */
import { NUM_OP_LABELS, TEXT_OP_LABELS, DATE_OP_LABELS, type FilterColType, type FilterCondition, type NumOp, type TextOp, type DateOp } from './filter-engine'

export interface FilterPopupHostOptions {
  values: string[]
  selected: string[] | null // null = all; [] = none
  sortDir: 'asc' | 'desc' | null
  colType: FilterColType
  currentCond: FilterCondition | null
  condActive: boolean
  /** 视口坐标(fixed 定位)。 */
  x: number
  y: number
  initialTab?: 'values' | 'condition'
  onSort: (dir: 'asc' | 'desc') => void
  onApplyValues: (checked: string[]) => void
  onApplyCondition: (cond: FilterCondition | null) => void
  onClear: () => void
  onClose: () => void
}

const BTN = 'height:27px;padding:0 12px;border:1px solid #d0d3d6;border-radius:5px;background:#fff;cursor:pointer;font:inherit;font-size:12px;color:#444'
const OK = 'height:27px;padding:0 12px;border:1px solid #21a366;border-radius:5px;background:#21a366;color:#fff;cursor:pointer;font:inherit;font-size:12px'
const INP = 'height:26px;padding:0 8px;border:1px solid #d0d5dd;border-radius:4px;font:inherit;box-sizing:border-box'
const SEL = `${INP};background:#fff;cursor:pointer`
const VALUE_ROW_HEIGHT = 26
const VALUE_LIST_HEIGHT = 220
const VALUE_OVERSCAN = 5
function esc(s: string): string { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string) }
function opts(labels: Record<string, string>, sel?: string): string {
  return Object.entries(labels).map(([v, t]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${t}</option>`).join('')
}
function toDateInput(ms: number): string {
  const d = new Date(ms); const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export class FilterPopupHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private checked = new Set<string>()
  private search = ''
  private tab: 'values' | 'condition' = 'values'
  private o!: FilterPopupHostOptions

  isOpen(): boolean { return this.el !== null }

  show(o: FilterPopupHostOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    this.o = o
    if (o.selected !== null) {
      const selected = new Set(o.selected)
      this.checked = new Set(o.values.filter(v => selected.has(v)))
    } else {
      this.checked = new Set(o.values)
    }
    this.search = ''
    this.tab = o.initialTab ?? (o.condActive ? 'condition' : 'values')
    const root = document.createElement('div')
    root.className = 'ooxml-filterpop'
    root.style.cssText = `position:fixed;left:${o.x}px;top:${o.y}px;z-index:10000;width:270px;max-width:92vw;background:#fff;border:1px solid #cfd3d7;border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.22);font:13px/1.5 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329;display:flex;flex-direction:column`
    document.body.appendChild(root)
    this.el = root
    this.render()

    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.emitClose() }
    const onDown = (e: MouseEvent) => { if (this.el && !this.el.contains(e.target as Node)) this.emitClose() }
    const attach = setTimeout(() => document.addEventListener('mousedown', onDown), 0)
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => { clearTimeout(attach); document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true) }
  }

  private condLabel(): string {
    return this.o.colType === 'number' ? '数字筛选' : this.o.colType === 'date' ? '日期筛选' : '文本筛选'
  }

  private render(): void {
    const root = this.el
    if (!root) return
    const o = this.o
    const tabBtn = (id: 'values' | 'condition', label: string) =>
      `<button data-tab="${id}" style="border:none;background:none;padding:8px 10px;cursor:pointer;font:inherit;border-bottom:2px solid ${this.tab === id ? '#21a366' : 'transparent'};color:${this.tab === id ? '#1b7a4d' : '#475467'};font-weight:${this.tab === id ? 600 : 400}">${label}</button>`
    root.innerHTML =
      `<div style="display:flex;align-items:center;border-bottom:1px solid #eef0f2;padding:0 4px">${tabBtn('values', '按内容')}${tabBtn('condition', this.condLabel())}<span style="flex:1"></span><button data-clear style="border:none;background:none;color:#1a73e8;cursor:pointer;font:inherit;padding:8px 8px">清除筛选</button></div>` +
      `<div style="display:flex;gap:6px;padding:8px 8px 0"><button data-sort="asc" style="${BTN};flex:1${o.sortDir === 'asc' ? ';background:#d6e9d9;border-color:#21a366;color:#1b7a4d;font-weight:600' : ''}">↑ 升序</button><button data-sort="desc" style="${BTN};flex:1${o.sortDir === 'desc' ? ';background:#d6e9d9;border-color:#21a366;color:#1b7a4d;font-weight:600' : ''}">↓ 降序</button></div>` +
      `<div data-body style="padding:8px"></div>`
    const body = root.querySelector('[data-body]') as HTMLElement
    if (this.tab === 'values') this.renderValues(body)
    else this.renderCondition(body)

    root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { this.tab = (b as HTMLElement).dataset.tab as 'values' | 'condition'; this.render() }))
    root.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => { o.onSort((b as HTMLElement).dataset.sort as 'asc' | 'desc'); this.close() }))
    root.querySelector('[data-clear]')?.addEventListener('click', () => { o.onClear(); this.close() })
  }

  // ---- 按内容(值复选)----
  private renderValues(body: HTMLElement): void {
    body.innerHTML =
      `<input data-search style="${INP};width:100%;margin-bottom:6px" placeholder="搜索…" value="${esc(this.search)}">` +
      `<label style="display:flex;align-items:center;gap:6px;font-weight:600;padding:2px"><input type="checkbox" data-all> <span data-all-label>(全选)</span></label>` +
      `<div data-list style="max-height:${VALUE_LIST_HEIGHT}px;overflow:auto;overflow-anchor:none;border:1px solid #eceef0;border-radius:4px;padding:2px;margin:4px 0"><div data-value-window></div></div>` +
      `<div style="display:flex;justify-content:flex-end;gap:8px"><button data-cancel style="${BTN}">取消</button><button data-ok style="${OK}">确定</button></div>`
    const searchEl = body.querySelector('[data-search]') as HTMLInputElement
    const allEl = body.querySelector('[data-all]') as HTMLInputElement
    const allLabel = body.querySelector('[data-all-label]') as HTMLElement
    const listEl = body.querySelector('[data-list]') as HTMLElement
    const valueWindow = listEl.querySelector('[data-value-window]') as HTMLElement
    let shown: string[] = []
    let checkedCount = 0
    let first = -1
    let last = -1

    const syncAll = () => { allEl.checked = shown.length > 0 && checkedCount === shown.length }
    const option = (index: number) => valueWindow.querySelector<HTMLInputElement>(`[data-value-index="${index}"]`)
    const renderWindow = (force = false) => {
      const start = Math.min(shown.length, Math.max(0, Math.floor(listEl.scrollTop / VALUE_ROW_HEIGHT) - VALUE_OVERSCAN))
      const end = Math.min(shown.length, Math.ceil((listEl.scrollTop + VALUE_LIST_HEIGHT) / VALUE_ROW_HEIGHT) + VALUE_OVERSCAN)
      if (!force && start === first && end === last) return
      first = start
      last = end
      const active = document.activeElement
      const focused = active instanceof HTMLInputElement && valueWindow.contains(active) ? Number(active.dataset.valueIndex) : -1
      valueWindow.style.paddingTop = `${start * VALUE_ROW_HEIGHT}px`
      valueWindow.style.paddingBottom = `${(shown.length - end) * VALUE_ROW_HEIGHT}px`
      valueWindow.innerHTML = shown.length
        ? shown.slice(start, end).map((v, offset) => `<label style="display:flex;align-items:center;gap:6px;padding:3px 4px;height:${VALUE_ROW_HEIGHT}px;box-sizing:border-box;border-radius:3px;cursor:pointer;min-width:max-content;white-space:nowrap"><input type="checkbox" data-v="${esc(v)}" data-value-index="${start + offset}" ${this.checked.has(v) ? 'checked' : ''}><span>${esc(v)}</span></label>`).join('')
        : '<div style="color:#aaa;text-align:center;padding:10px">无匹配值</div>'
      if (focused >= start && focused < end) option(focused)?.focus({ preventScroll: true })
    }
    const refreshList = () => {
      const q = this.search.trim().toLowerCase()
      const searching = q.length > 0
      shown = searching ? this.o.values.filter((v) => v.toLowerCase().includes(q)) : this.o.values
      checkedCount = searching ? shown.reduce((count, v) => count + Number(this.checked.has(v)), 0) : this.checked.size
      syncAll()
      allLabel.textContent = searching ? '(全选搜索结果)' : '(全选)'
      listEl.scrollTop = 0
      renderWindow(true)
    }
    listEl.addEventListener('scroll', () => renderWindow(), { passive: true })
    valueWindow.addEventListener('change', e => {
      const input = e.target as HTMLInputElement
      const v = shown[Number(input.dataset.valueIndex)]
      if (v === undefined || this.checked.has(v) === input.checked) return
      if (input.checked) this.checked.add(v)
      else this.checked.delete(v)
      checkedCount += input.checked ? 1 : -1
      syncAll()
    })
    valueWindow.addEventListener('keydown', e => {
      const current = Number((e.target as HTMLInputElement).dataset.valueIndex)
      if (!Number.isInteger(current)) return
      const next = e.key === 'ArrowDown' ? Math.min(shown.length - 1, current + 1)
        : e.key === 'ArrowUp' ? Math.max(0, current - 1)
          : e.key === 'Home' ? 0 : e.key === 'End' ? shown.length - 1 : -1
      if (next < 0) return
      e.preventDefault()
      const top = next * VALUE_ROW_HEIGHT
      if (top < listEl.scrollTop) listEl.scrollTop = top
      else if (top + VALUE_ROW_HEIGHT > listEl.scrollTop + listEl.clientHeight - 4) listEl.scrollTop = top + VALUE_ROW_HEIGHT - listEl.clientHeight + 4
      renderWindow()
      option(next)?.focus({ preventScroll: true })
    })
    // 搜索框必须保持同一个 DOM 节点。中文输入法 composition 期间替换节点会丢失候选态、留下裸拼音。
    searchEl.addEventListener('input', () => { this.search = searchEl.value; refreshList() })
    allEl.addEventListener('change', (e) => {
      const on = (e.target as HTMLInputElement).checked
      for (const v of shown) on ? this.checked.add(v) : this.checked.delete(v)
      checkedCount = on ? shown.length : 0
      syncAll()
      renderWindow(true)
    })
    refreshList()
    body.querySelector('[data-cancel]')?.addEventListener('click', () => this.emitClose())
    // 确定:对齐 WPS/Excel —— 搜索激活时 = 「筛选到当前搜索结果里被勾选的值」(shown ∩ checked,
    // 忽略搜索框外未见的勾选项);无搜索时 shown = 全部值,shown ∩ checked === checked(与旧行为等价)。
    // 这修掉「搜出 2 条 → 直接确定 → 却没筛」的问题:此前旧勾选(全选默认态)仍留在 checked,导致等于全选=不筛。
    body.querySelector('[data-ok]')?.addEventListener('click', () => {
      const effective = shown.filter((v) => this.checked.has(v))
      this.o.onApplyValues(effective)
      this.close()
    })
  }

  // ---- 条件筛选(数字/文本/日期)----
  private renderCondition(body: HTMLElement): void {
    const cur = this.o.currentCond
    const foot = `<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px"><button data-cancel style="${BTN}">取消</button><button data-ok style="${OK}">确定</button></div>`
    if (this.o.colType === 'text') {
      const op = cur?.type === 'text' ? cur.op : 'contains'
      const s = cur?.type === 'text' ? cur.s : ''
      body.innerHTML = `<div style="display:flex;gap:8px;align-items:center"><select data-op style="${SEL};flex:0 0 110px">${opts(TEXT_OP_LABELS, op)}</select><input data-s style="${INP};flex:1" value="${esc(s)}" placeholder="值"></div>` + foot
    } else if (this.o.colType === 'date') {
      const op = cur?.type === 'date' ? cur.op : 'before'
      const a = cur?.type === 'date' ? toDateInput(cur.a) : ''
      const b = cur?.type === 'date' && cur.b !== undefined ? toDateInput(cur.b) : ''
      body.innerHTML =
        `<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><select data-op style="${SEL};flex:0 0 90px">${opts(DATE_OP_LABELS, op)}</select><input type="date" data-a style="${INP};flex:1" value="${a}"></div>` +
        `<div data-brow style="display:${op === 'between' ? 'flex' : 'none'};gap:8px;align-items:center"><span style="flex:0 0 90px;text-align:center;color:#667085">到</span><input type="date" data-b style="${INP};flex:1" value="${b}"></div>` + foot
      const sel = body.querySelector('[data-op]') as HTMLSelectElement
      sel.addEventListener('change', () => { (body.querySelector('[data-brow]') as HTMLElement).style.display = sel.value === 'between' ? 'flex' : 'none' })
    } else {
      const mode = cur?.type === 'top10' ? 'top10' : cur?.type === 'aboveAvg' ? 'aboveAvg' : cur?.type === 'belowAvg' ? 'belowAvg' : 'op'
      const op = cur?.type === 'number' ? cur.op : 'gt'
      const a = cur?.type === 'number' ? String(cur.a) : ''
      const b = cur?.type === 'number' && cur.b !== undefined ? String(cur.b) : ''
      const t10 = cur?.type === 'top10' ? cur : { bottom: false, percent: false, n: 10 }
      body.innerHTML =
        `<select data-mode style="${SEL};width:100%;margin-bottom:8px"><option value="op"${mode === 'op' ? ' selected' : ''}>按运算符</option><option value="top10"${mode === 'top10' ? ' selected' : ''}>前十项</option><option value="aboveAvg"${mode === 'aboveAvg' ? ' selected' : ''}>高于平均值</option><option value="belowAvg"${mode === 'belowAvg' ? ' selected' : ''}>低于平均值</option></select>` +
        `<div data-op-form style="display:${mode === 'op' ? 'block' : 'none'}"><div style="display:flex;gap:8px;align-items:center"><select data-op style="${SEL};flex:0 0 110px">${opts(NUM_OP_LABELS, op)}</select><input data-a type="number" style="${INP};flex:1" value="${esc(a)}"></div><div data-brow style="display:${op === 'between' || op === 'notBetween' ? 'flex' : 'none'};gap:8px;align-items:center;margin-top:8px"><span style="flex:0 0 110px;text-align:center;color:#667085">与</span><input data-b type="number" style="${INP};flex:1" value="${esc(b)}"></div></div>` +
        `<div data-top-form style="display:${mode === 'top10' ? 'flex' : 'none'};gap:8px;align-items:center"><select data-bottom style="${SEL};flex:0 0 70px"><option value="0"${!t10.bottom ? ' selected' : ''}>最大</option><option value="1"${t10.bottom ? ' selected' : ''}>最小</option></select><input data-n type="number" min="1" style="${INP};flex:1" value="${t10.n}"><select data-percent style="${SEL};flex:0 0 76px"><option value="0"${!t10.percent ? ' selected' : ''}>项</option><option value="1"${t10.percent ? ' selected' : ''}>百分比</option></select></div>` + foot
      const modeSel = body.querySelector('[data-mode]') as HTMLSelectElement
      modeSel.addEventListener('change', () => {
        ;(body.querySelector('[data-op-form]') as HTMLElement).style.display = modeSel.value === 'op' ? 'block' : 'none'
        ;(body.querySelector('[data-top-form]') as HTMLElement).style.display = modeSel.value === 'top10' ? 'flex' : 'none'
      })
      const opSel = body.querySelector('[data-op]') as HTMLSelectElement
      opSel.addEventListener('change', () => { (body.querySelector('[data-brow]') as HTMLElement).style.display = (opSel.value === 'between' || opSel.value === 'notBetween') ? 'flex' : 'none' })
    }
    body.querySelector('[data-cancel]')?.addEventListener('click', () => this.emitClose())
    body.querySelector('[data-ok]')?.addEventListener('click', () => { const c = this.collectCondition(body); if (c) { this.o.onApplyCondition(c); this.close() } })
  }

  private collectCondition(body: HTMLElement): FilterCondition | null {
    const val = (s: string) => (body.querySelector(s) as HTMLInputElement | HTMLSelectElement | null)?.value ?? ''
    if (this.o.colType === 'text') { const s = val('[data-s]'); return s ? { type: 'text', op: val('[data-op]') as TextOp, s } : null }
    if (this.o.colType === 'date') {
      const op = val('[data-op]') as DateOp; const a = Date.parse(val('[data-a]')); if (isNaN(a)) return null
      if (op === 'between') { const b = Date.parse(val('[data-b]')); if (isNaN(b)) return null; return { type: 'date', op, a, b } }
      return { type: 'date', op, a }
    }
    const mode = val('[data-mode]')
    if (mode === 'aboveAvg') return { type: 'aboveAvg' }
    if (mode === 'belowAvg') return { type: 'belowAvg' }
    if (mode === 'top10') { const n = Number(val('[data-n]')); if (!Number.isFinite(n) || n <= 0) return null; return { type: 'top10', bottom: val('[data-bottom]') === '1', percent: val('[data-percent]') === '1', n } }
    const op = val('[data-op]') as NumOp; const a = Number(val('[data-a]')); if (!Number.isFinite(a)) return null
    if (op === 'between' || op === 'notBetween') { const b = Number(val('[data-b]')); if (!Number.isFinite(b)) return null; return { type: 'number', op, a, b } }
    return { type: 'number', op, a }
  }

  private emitClose(): void { const cb = this.o?.onClose; this.close(); cb?.() }
  close(): void {
    this.cleanup?.(); this.cleanup = null
    this.el?.remove(); this.el = null
  }
  dispose(): void { this.close() }
}
