/**
 * 页面设置对话框(框架无关 plain DOM,三壳共用 —— 同 number-format-dialog-host 模式)。1.16.0 页面选项卡。
 * 方向 / 纸张 / 缩放 / 页边距(mm)/ 打印区域(从选区)/ 打印标题(顶端行 + 左侧列)→ 确定即 setPageSetup。
 */
import type { PageSetupModel, MergeRange } from '../model/types'
import { colIndexToLetters } from '../layout/grid-metrics'

/** 列字母 → 0-based 索引('A'→0,'AB'→27)。 */
function lettersToColIndex(s: string): number {
  let col = 0
  for (const ch of s) col = col * 26 + (ch.charCodeAt(0) - 64)
  return col - 1
}

export interface PageSetupDialogOptions {
  current: PageSetupModel
  hasSelection: boolean
  onApply: (ps: PageSetupModel) => void
  onPrintAreaFromSelection: () => void
}

const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const PRIMARY = `${BTN};border:1px solid #1b7f4d;background:#21a366;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const IN = 'height:28px;border:1px solid #d0d5dd;border-radius:4px;padding:0 6px;font:inherit;width:70px'

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
}
/** MergeRange → A1:B2 */
function rangeA1(r: MergeRange): string {
  return `${colIndexToLetters(r.left)}${r.top + 1}:${colIndexToLetters(r.right)}${r.bottom + 1}`
}
/** "1:2"(1-based 行)→ [0,1];空/非法 → undefined */
function parseRowRange(s: string): [number, number] | undefined {
  const m = /^\s*(\d+)\s*[:\-]?\s*(\d+)?\s*$/.exec(s)
  if (!m) return undefined
  const a = Number(m[1]) - 1
  const b = m[2] ? Number(m[2]) - 1 : a
  return a >= 0 && b >= a ? [a, b] : undefined
}
/** "A:B"(列字母)→ [0,1];空/非法 → undefined */
function parseColRange(s: string): [number, number] | undefined {
  const m = /^\s*([A-Za-z]+)\s*[:\-]?\s*([A-Za-z]+)?\s*$/.exec(s)
  if (!m) return undefined
  const a = lettersToColIndex(m[1].toUpperCase())
  const b = m[2] ? lettersToColIndex(m[2].toUpperCase()) : a
  return a >= 0 && b >= a ? [a, b] : undefined
}

export class PageSetupDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private ps: PageSetupModel = {}
  private o!: PageSetupDialogOptions

  show(opts: PageSetupDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    this.o = opts
    this.ps = JSON.parse(JSON.stringify(opts.current || {}))

    const mask = document.createElement('div')
    mask.className = 'ooxml-pagesetup-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-pagesetup-card'
    card.style.cssText = "width:480px;max-width:94vw;max-height:90vh;overflow:auto;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.5 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"
    mask.appendChild(card)
    document.body.appendChild(mask)
    this.el = mask
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.close() }
    mask.addEventListener('mousedown', (e) => { if (e.target === mask) this.close() })
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => document.removeEventListener('keydown', onKey, true)
    this.render(card)
  }

  private render(card: HTMLElement): void {
    const ps = this.ps
    const m = ps.margins || { top: 19, right: 18, bottom: 19, left: 18, header: 8, footer: 8 }
    const row = (label: string, inner: string) => `<div style="display:flex;align-items:center;gap:10px;margin-bottom:9px"><span style="flex:0 0 74px;color:#475467">${label}</span>${inner}</div>`
    const marginIn = (k: keyof typeof m, lb: string) => `<label style="display:inline-flex;align-items:center;gap:4px">${lb}<input data-m="${k}" type="number" min="0" step="1" value="${m[k]}" style="${IN};width:56px"></label>`
    card.innerHTML = [
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:13px 16px;border-bottom:1px solid #eef0f2;font-weight:600">',
      '<span>页面设置</span><button data-close style="border:0;background:none;font-size:20px;line-height:1;color:#8a8f98;cursor:pointer">×</button></div>',
      '<div style="padding:14px 16px">',
      row('方向', `<label style="margin-right:14px;cursor:pointer"><input type="radio" name="ori" data-ori="portrait"${ps.orientation !== 'landscape' ? ' checked' : ''}> 纵向</label><label style="cursor:pointer"><input type="radio" name="ori" data-ori="landscape"${ps.orientation === 'landscape' ? ' checked' : ''}> 横向</label>`),
      row('纸张', `<select data-paper style="${IN};width:120px">${(['a4', 'a3', 'letter'] as const).map((p) => `<option value="${p}"${(Array.isArray(ps.paperFormat) ? 'a4' : (ps.paperFormat || 'a4')) === p ? ' selected' : ''}>${p.toUpperCase()}</option>`).join('')}</select>`),
      row('缩放', `<label style="display:inline-flex;align-items:center;gap:4px"><input data-scale type="number" min="10" max="400" value="${ps.scale ?? 100}" style="${IN};width:64px"${ps.fitToPage ? ' disabled' : ''}> %</label><label style="margin-left:14px;cursor:pointer"><input data-fit type="checkbox"${ps.fitToPage ? ' checked' : ''}> 适应一页宽</label>`),
      row('页边距', `<div style="display:flex;flex-wrap:wrap;gap:6px 10px">${marginIn('top', '上')}${marginIn('bottom', '下')}${marginIn('left', '左')}${marginIn('right', '右')}${marginIn('header', '页眉')}${marginIn('footer', '页脚')}<span style="color:#98a2b3;align-self:center">mm</span></div>`),
      row('打印区域', `<span data-pa style="flex:1;color:${ps.printArea ? '#1f2329' : '#98a2b3'}">${ps.printArea ? esc(rangeA1(ps.printArea)) : '(整表)'}</span><button data-pa-sel style="${PLAIN};height:26px;padding:0 10px"${this.o.hasSelection ? '' : ' disabled'}>设为当前选区</button>${ps.printArea ? '<button data-pa-clr style="' + PLAIN + ';height:26px;padding:0 8px">清除</button>' : ''}`),
      row('打印标题', `<label style="display:inline-flex;align-items:center;gap:4px">顶端行<input data-tr value="${ps.printTitleRows ? ps.printTitleRows[0] + 1 + ':' + (ps.printTitleRows[1] + 1) : ''}" placeholder="如 1:1" style="${IN};width:64px"></label><label style="display:inline-flex;align-items:center;gap:4px;margin-left:10px">左侧列<input data-tc value="${ps.printTitleCols ? colIndexToLetters(ps.printTitleCols[0]) + ':' + colIndexToLetters(ps.printTitleCols[1]) : ''}" placeholder="如 A:A" style="${IN};width:64px"></label>`),
      '</div>',
      '<div style="display:flex;justify-content:flex-end;gap:8px;padding:12px 16px;background:#fafbfc;border-top:1px solid #eef0f2">',
      `<button data-cancel style="${PLAIN}">取消</button><button data-ok style="${PRIMARY}">确定</button>`,
      '</div>',
    ].join('')

    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-cancel]')?.addEventListener('click', () => this.close())
    card.querySelectorAll('[data-ori]').forEach((r) => r.addEventListener('change', () => { this.ps.orientation = (r as HTMLElement).dataset.ori as 'portrait' | 'landscape' }))
    card.querySelector('[data-paper]')?.addEventListener('change', (e) => { this.ps.paperFormat = (e.target as HTMLSelectElement).value as 'a4' | 'a3' | 'letter' })
    card.querySelector('[data-scale]')?.addEventListener('change', (e) => { this.ps.scale = Math.max(10, Math.min(400, Number((e.target as HTMLInputElement).value) || 100)) })
    card.querySelector('[data-fit]')?.addEventListener('change', (e) => { this.ps.fitToPage = (e.target as HTMLInputElement).checked; this.render(card) })
    card.querySelectorAll('[data-m]').forEach((el) => el.addEventListener('change', () => {
      const t = el as HTMLInputElement
      const cur = this.ps.margins || { top: 19, right: 18, bottom: 19, left: 18, header: 8, footer: 8 }
      this.ps.margins = { ...cur, [t.dataset.m as string]: Math.max(0, Number(t.value) || 0) }
    }))
    card.querySelector('[data-pa-sel]')?.addEventListener('click', () => { this.o.onPrintAreaFromSelection(); this.close() })
    card.querySelector('[data-pa-clr]')?.addEventListener('click', () => { delete this.ps.printArea; this.render(card) })
    card.querySelector('[data-ok]')?.addEventListener('click', () => {
      const tr = (card.querySelector('[data-tr]') as HTMLInputElement).value
      const tc = (card.querySelector('[data-tc]') as HTMLInputElement).value
      const rr = parseRowRange(tr); const cc = parseColRange(tc)
      if (rr) this.ps.printTitleRows = rr; else delete this.ps.printTitleRows
      if (cc) this.ps.printTitleCols = cc; else delete this.ps.printTitleCols
      this.o.onApply(this.ps)
      this.close()
    })
  }

  close(): void {
    this.cleanup?.()
    this.cleanup = null
    this.el?.remove()
    this.el = null
  }
  dispose(): void { this.close() }
}
