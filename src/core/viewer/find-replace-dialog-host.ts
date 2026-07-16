/**
 * 查找和替换对话框(框架无关 DOM,三壳共用一份 —— WPS 1:1)。1.16.1。
 * 模态脱(modeless):浮动面板、可拖动标题栏,不遮蔽网格,查找高亮/选区跟随可见。
 * 双分页签「查找 / 替换」+ 选项区(范围 工作表/工作簿、搜索 按行/按列、查找范围 值/公式/批注、
 * 区分大小写、单元格匹配、通配符)+「全部查找」结果表(工作表 · 单元格 · 值,点击跳转)。
 * 状态真相在 ViewerController;本 host 只做 UI + 回调,靠 refresh() 同步计数/结果表。
 */
import type { FindScope, FindDirection, FindLookIn } from './find-engine'

export interface FindDialogState {
  query: string
  replace: string
  matchCase: boolean
  wholeCell: boolean
  wildcard: boolean
  scope: FindScope
  direction: FindDirection
  lookIn: FindLookIn
  count: number
  index: number
}

export interface FindResultRow {
  sheet: number
  sheetName: string
  row: number
  col: number
  value: string
}

export interface FindReplaceDialogOptions {
  editable: boolean
  initialTab?: 'find' | 'replace'
  getState: () => FindDialogState
  onQuery: (v: string) => void
  onReplace: (v: string) => void
  onMatchCase: (v: boolean) => void
  onWholeCell: (v: boolean) => void
  onWildcard: (v: boolean) => void
  onScope: (v: FindScope) => void
  onDirection: (v: FindDirection) => void
  onLookIn: (v: FindLookIn) => void
  onFindNext: () => void
  onFindPrev: () => void
  onFindAll: () => FindResultRow[]
  onGotoResult: (globalIndex: number) => void
  onReplaceOne: () => void
  onReplaceAll: () => number
  onClose: () => void
}

const BTN = 'height:28px;padding:0 12px;border:1px solid #d0d3d6;border-radius:5px;background:#fff;cursor:pointer;font:inherit;font-size:12px;color:#444'
const OK = 'height:28px;padding:0 12px;border:1px solid #21a366;border-radius:5px;background:#21a366;color:#fff;cursor:pointer;font:inherit;font-size:12px'
const INP = 'height:28px;padding:0 8px;border:1px solid #d0d5dd;border-radius:4px;font:inherit;box-sizing:border-box'
const SEL = `${INP};background:#fff;cursor:pointer`

/** 列标 0 → A, 1 → B … 供结果表显示单元格引用。 */
function colName(col: number): string {
  let s = ''
  let n = col
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1 } while (n >= 0)
  return s
}
function esc(s: string): string { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string) }

export class FindReplaceDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private o!: FindReplaceDialogOptions
  private tab: 'find' | 'replace' = 'find'
  // 持久 DOM 引用(避免整体重渲丢焦点)
  private qInput?: HTMLInputElement
  private rInput?: HTMLInputElement
  private replaceRow?: HTMLElement
  private replaceBtns?: HTMLElement
  private countEl?: HTMLElement
  private tabFindBtn?: HTMLButtonElement
  private tabRepBtn?: HTMLButtonElement
  private resultsWrap?: HTMLElement

  isOpen(): boolean { return this.el !== null }

  open(o: FindReplaceDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    this.o = o
    this.tab = o.initialTab ?? 'find'
    const st = o.getState()
    const root = document.createElement('div')
    root.className = 'ooxml-finddlg'
    root.style.cssText = 'position:fixed;left:50%;top:76px;transform:translateX(-50%);z-index:10000;width:396px;max-width:96vw;background:#fff;border:1px solid #cfd3d7;border-radius:8px;box-shadow:0 10px 34px rgba(0,0,0,.24);font:13px/1.5 -apple-system,\'Segoe UI\',\'Microsoft YaHei\',sans-serif;color:#1f2329'
    root.innerHTML = this.template(st)
    document.body.appendChild(root)
    this.el = root
    this.bind()

    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && this.el?.contains(document.activeElement)) this.emitClose() }
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => document.removeEventListener('keydown', onKey, true)
  }

  private template(st: FindDialogState): string {
    const rep = this.o.editable
    const tabBtn = (id: string, label: string, on: boolean) =>
      `<button data-tab="${id}" style="border:none;background:none;padding:7px 14px;cursor:pointer;font:inherit;border-bottom:2px solid ${on ? '#21a366' : 'transparent'};color:${on ? '#1b7a4d' : '#475467'};font-weight:${on ? 600 : 400}">${label}</button>`
    const opt = (v: string, t: string, sel: string) => `<option value="${v}"${v === sel ? ' selected' : ''}>${t}</option>`
    return (
      // 标题栏(可拖动)
      `<div data-drag style="display:flex;align-items:center;padding:8px 10px;cursor:move;border-bottom:1px solid #eef0f2">` +
        `<span style="font-weight:600">查找和替换</span><span style="flex:1"></span>` +
        `<button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#667085;line-height:1">×</button></div>` +
      // 分页签
      `<div style="display:flex;border-bottom:1px solid #eef0f2;padding:0 6px">${tabBtn('find', '查找', this.tab === 'find')}${rep ? tabBtn('replace', '替换', this.tab === 'replace') : ''}</div>` +
      `<div style="padding:10px 12px">` +
        // 查找内容
        `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><label style="flex:0 0 64px;color:#475467">查找内容</label><input data-q style="${INP};flex:1" value="${esc(st.query)}" placeholder="输入查找内容"></div>` +
        // 替换为(仅替换 tab)
        `<div data-rep-row style="display:${this.tab === 'replace' ? 'flex' : 'none'};align-items:center;gap:8px;margin-bottom:8px"><label style="flex:0 0 64px;color:#475467">替换为</label><input data-r style="${INP};flex:1" value="${esc(st.replace)}" placeholder="输入替换内容"></div>` +
        // 选项区
        `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0">` +
          `<label style="display:flex;align-items:center;gap:6px;color:#475467">范围<select data-scope style="${SEL};flex:1">${opt('sheet', '工作表', st.scope)}${opt('workbook', '工作簿', st.scope)}</select></label>` +
          `<label style="display:flex;align-items:center;gap:6px;color:#475467">搜索<select data-dir style="${SEL};flex:1">${opt('row', '按行', st.direction)}${opt('col', '按列', st.direction)}</select></label>` +
          `<label style="display:flex;align-items:center;gap:6px;color:#475467">查找范围<select data-lookin style="${SEL};flex:1">${opt('value', '值', st.lookIn)}${opt('formula', '公式', st.lookIn)}${opt('comment', '批注', st.lookIn)}</select></label>` +
          `<span></span>` +
        `</div>` +
        // 复选选项
        `<div style="display:flex;gap:14px;flex-wrap:wrap;margin:4px 0 8px">` +
          `<label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" data-case ${st.matchCase ? 'checked' : ''}>区分大小写</label>` +
          `<label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" data-whole ${st.wholeCell ? 'checked' : ''}>单元格匹配</label>` +
          `<label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" data-wild ${st.wildcard ? 'checked' : ''}>通配符</label>` +
        `</div>` +
        // 计数
        `<div data-count style="min-height:18px;color:#667085;font-size:12px;margin-bottom:6px">${this.countText(st)}</div>` +
        // 按钮
        `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">` +
          `<button data-findall style="${BTN}">全部查找</button>` +
          `<button data-prev style="${BTN}">查找上一个</button>` +
          `<button data-next style="${OK}">查找下一个</button>` +
          `<span data-rep-btns style="display:${this.tab === 'replace' ? 'contents' : 'none'}"><button data-repone style="${BTN}">替换</button><button data-repall style="${BTN}">全部替换</button></span>` +
        `</div>` +
        // 全部查找结果表
        `<div data-results style="display:none;margin-top:10px;border:1px solid #eceef0;border-radius:5px;overflow:hidden"></div>` +
      `</div>`
    )
  }

  private countText(st: FindDialogState): string {
    if (!st.query) return ''
    if (st.count === 0) return '无结果'
    return `第 ${st.index + 1} 个,共 ${st.count} 个`
  }

  private bind(): void {
    const root = this.el!
    const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T
    this.qInput = $('[data-q]'); this.rInput = $('[data-r]')
    this.replaceRow = $('[data-rep-row]'); this.replaceBtns = $('[data-rep-btns]')
    this.countEl = $('[data-count]'); this.resultsWrap = $('[data-results]')
    this.tabFindBtn = $('[data-tab="find"]'); this.tabRepBtn = root.querySelector('[data-tab="replace"]') as HTMLButtonElement

    this.qInput.addEventListener('input', () => this.o.onQuery(this.qInput!.value))
    this.qInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); (e.shiftKey ? this.o.onFindPrev() : this.o.onFindNext()) }
    })
    this.rInput?.addEventListener('input', () => this.o.onReplace(this.rInput!.value))
    this.rInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.o.onReplaceOne() } })

    $<HTMLSelectElement>('[data-scope]').addEventListener('change', (e) => this.o.onScope((e.target as HTMLSelectElement).value as FindScope))
    $<HTMLSelectElement>('[data-dir]').addEventListener('change', (e) => this.o.onDirection((e.target as HTMLSelectElement).value as FindDirection))
    $<HTMLSelectElement>('[data-lookin]').addEventListener('change', (e) => { this.o.onLookIn((e.target as HTMLSelectElement).value as FindLookIn); this.syncReplaceEnabled() })
    $<HTMLInputElement>('[data-case]').addEventListener('change', (e) => this.o.onMatchCase((e.target as HTMLInputElement).checked))
    $<HTMLInputElement>('[data-whole]').addEventListener('change', (e) => this.o.onWholeCell((e.target as HTMLInputElement).checked))
    $<HTMLInputElement>('[data-wild]').addEventListener('change', (e) => this.o.onWildcard((e.target as HTMLInputElement).checked))

    $('[data-findall]').addEventListener('click', () => this.renderResults(this.o.onFindAll()))
    $('[data-prev]').addEventListener('click', () => this.o.onFindPrev())
    $('[data-next]').addEventListener('click', () => this.o.onFindNext())
    root.querySelector('[data-repone]')?.addEventListener('click', () => this.o.onReplaceOne())
    root.querySelector('[data-repall]')?.addEventListener('click', () => { this.o.onReplaceAll(); this.refresh() })
    $('[data-close]').addEventListener('click', () => this.emitClose())

    root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => this.switchTab((b as HTMLElement).dataset.tab as 'find' | 'replace')))
    this.enableDrag($('[data-drag]'))
    this.syncReplaceEnabled()
    // 打开即聚焦查找框
    setTimeout(() => this.qInput?.focus(), 0)
  }

  private switchTab(tab: 'find' | 'replace'): void {
    if (!this.o.editable && tab === 'replace') return
    this.tab = tab
    const on = (b: HTMLButtonElement | undefined, active: boolean) => {
      if (!b) return
      b.style.borderBottom = `2px solid ${active ? '#21a366' : 'transparent'}`
      b.style.color = active ? '#1b7a4d' : '#475467'
      b.style.fontWeight = active ? '600' : '400'
    }
    on(this.tabFindBtn, tab === 'find'); on(this.tabRepBtn, tab === 'replace')
    if (this.replaceRow) this.replaceRow.style.display = tab === 'replace' ? 'flex' : 'none'
    if (this.replaceBtns) this.replaceBtns.style.display = tab === 'replace' ? 'contents' : 'none'
  }

  /** 批注 lookIn 只查不替:禁用替换按钮。 */
  private syncReplaceEnabled(): void {
    const st = this.o.getState()
    const dis = st.lookIn === 'comment'
    this.replaceBtns?.querySelectorAll('button').forEach((b) => {
      ;(b as HTMLButtonElement).disabled = dis
      ;(b as HTMLButtonElement).style.opacity = dis ? '0.5' : '1'
      ;(b as HTMLButtonElement).title = dis ? '批注仅支持查找,不支持替换' : ''
    })
  }

  /** 计数/状态刷新(控制器 onFindChange 时调)。不重建 DOM,不丢焦点。 */
  refresh(): void {
    if (!this.el) return
    const st = this.o.getState()
    if (this.countEl) this.countEl.textContent = this.countText(st)
    // 结果表若开着,重算(替换后行数会变)
    if (this.resultsWrap && this.resultsWrap.style.display !== 'none') this.renderResults(this.o.onFindAll())
  }

  private renderResults(rows: FindResultRow[]): void {
    const wrap = this.resultsWrap
    if (!wrap) return
    wrap.style.display = 'block'
    if (!rows.length) {
      wrap.innerHTML = '<div style="padding:10px;text-align:center;color:#98a2b3;font-size:12px">无匹配结果</div>'
      return
    }
    const head = '<div style="display:grid;grid-template-columns:1fr 78px 1.4fr;background:#f6f7f9;font-size:12px;color:#667085;font-weight:600;border-bottom:1px solid #eceef0"><span style="padding:5px 8px">工作表</span><span style="padding:5px 8px">单元格</span><span style="padding:5px 8px">值</span></div>'
    const body = rows.map((r, gi) =>
      `<div data-gi="${gi}" style="display:grid;grid-template-columns:1fr 78px 1.4fr;font-size:12px;cursor:pointer;border-bottom:1px solid #f2f3f5"><span style="padding:5px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.sheetName)}</span><span style="padding:5px 8px;color:#475467">${colName(r.col)}${r.row + 1}</span><span style="padding:5px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(r.value)}">${esc(r.value)}</span></div>`,
    ).join('')
    wrap.innerHTML = head + `<div style="max-height:180px;overflow:auto">${body}</div>`
    wrap.querySelectorAll('[data-gi]').forEach((row) => {
      row.addEventListener('mouseenter', () => ((row as HTMLElement).style.background = '#eef7f1'))
      row.addEventListener('mouseleave', () => ((row as HTMLElement).style.background = ''))
      row.addEventListener('click', () => this.o.onGotoResult(Number((row as HTMLElement).dataset.gi)))
    })
  }

  private enableDrag(handle: HTMLElement): void {
    let sx = 0, sy = 0, ox = 0, oy = 0, dragging = false
    const onMove = (e: MouseEvent) => {
      if (!dragging || !this.el) return
      this.el.style.left = ox + (e.clientX - sx) + 'px'
      this.el.style.top = oy + (e.clientY - sy) + 'px'
      this.el.style.transform = 'none'
    }
    const onUp = () => { dragging = false; document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp) }
    handle.addEventListener('mousedown', (e) => {
      if ((e.target as HTMLElement).dataset.close !== undefined) return
      const r = this.el!.getBoundingClientRect()
      ox = r.left; oy = r.top; sx = e.clientX; sy = e.clientY; dragging = true
      this.el!.style.transform = 'none'; this.el!.style.left = r.left + 'px'; this.el!.style.top = r.top + 'px'
      document.addEventListener('mousemove', onMove); document.addEventListener('mouseup', onUp)
    })
  }

  private emitClose(): void { const cb = this.o?.onClose; this.close(); cb?.() }
  close(): void {
    this.cleanup?.(); this.cleanup = null
    this.el?.remove(); this.el = null
  }
  dispose(): void { this.close() }
}
