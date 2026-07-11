/**
 * 插入函数对话框(框架无关 DOM,三壳共用一份 —— 同 number-format-dialog-host 模式)。
 * 左:搜索 + 分类 + 函数列表;右:选中函数的签名 + 逐参数输入 + 实时结果预览 + 拼出的公式;底:取消/确定。
 * 只列**我们支持的**函数(FUNCTION_CATEGORIES);预览走宿主传入的 preview(把公式串喂内置引擎算)。
 */
import { FUNCTION_CATEGORIES, functionMeta, FUNCTION_NAMES } from '../formula/builtin/catalog'

export interface InsertFunctionDialogOptions {
  /** 直接定位到某函数的参数态(分类下拉点函数时用) */
  presetName?: string
  /** 传公式串 → 返回预览结果文本(宿主用内置引擎求值,读模型已提交值);出错返 '#...' */
  preview: (formula: string) => string
  /** 确定 → 插入活动格 */
  onInsert: (formula: string) => void
}

const IN = 'height:28px;padding:0 8px;border:1px solid #d0d5dd;border-radius:5px;font:inherit;outline:none;box-sizing:border-box'
const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const OK = `${BTN};border:none;background:#217346;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
}

export class InsertFunctionDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private o: InsertFunctionDialogOptions | null = null
  private search = ''
  private activeCat = 'common'
  private selected = ''
  private argVals: string[] = []

  isOpen(): boolean { return this.el !== null }

  show(opts: InsertFunctionDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    this.o = opts
    this.search = ''
    // 预设函数 → 定位其分类 + 选中
    this.selected = opts.presetName && FUNCTION_NAMES.includes(opts.presetName) ? opts.presetName : ''
    this.activeCat = this.selected ? (FUNCTION_CATEGORIES.find((c) => c.key !== 'common' && c.fns.includes(this.selected))?.key ?? 'common') : 'common'
    this.argVals = []

    const mask = document.createElement('div')
    mask.className = 'ooxml-insertfn-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-insertfn-card'
    card.style.cssText = "width:640px;max-width:95vw;max-height:90vh;overflow:hidden;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.5 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329;display:flex;flex-direction:column"
    card.innerHTML = this.template()
    mask.appendChild(card)
    document.body.appendChild(mask)
    this.el = mask

    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.close() }
    mask.addEventListener('mousedown', (e) => { if (e.target === mask) this.close() })
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => document.removeEventListener('keydown', onKey, true)

    this.wire(card)
    this.renderList(card)
    this.renderArgs(card)
  }

  private template(): string {
    return (
      `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eef0f2">` +
        `<strong style="font-size:14px">插入函数</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
      `<div style="display:flex;flex:1;min-height:340px">` +
        // 左:搜索 + 分类 + 函数列表
        `<div style="flex:0 0 230px;border-right:1px solid #eef0f2;display:flex;flex-direction:column;padding:10px">` +
          `<input data-search placeholder="搜索函数…" style="${IN};margin-bottom:8px">` +
          `<div data-cats style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px"></div>` +
          `<div data-fnlist style="flex:1;overflow:auto;border:1px solid #eef0f2;border-radius:6px"></div>` +
        `</div>` +
        // 右:参数 + 预览
        `<div data-argpanel style="flex:1;overflow:auto;padding:14px 16px"></div>` +
      `</div>` +
      `<div style="display:flex;justify-content:flex-end;gap:10px;padding:12px 16px;border-top:1px solid #eef0f2">` +
        `<button data-cancel style="${PLAIN}">取消</button><button data-ok style="${OK}">确定</button></div>`
    )
  }

  private wire(card: HTMLElement): void {
    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-cancel]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-ok]')?.addEventListener('click', () => {
      if (!this.selected) return
      this.o?.onInsert(this.assembled())
      this.close()
    })
    const searchEl = card.querySelector('[data-search]') as HTMLInputElement
    searchEl?.addEventListener('input', () => { this.search = searchEl.value.trim(); this.renderCats(card); this.renderList(card) })
    this.renderCats(card)
  }

  private renderCats(card: HTMLElement): void {
    const box = card.querySelector('[data-cats]') as HTMLElement
    if (!box) return
    if (this.search) { box.style.display = 'none'; return }
    box.style.display = 'flex'
    box.innerHTML = FUNCTION_CATEGORIES.map((c) =>
      `<button data-cat="${c.key}" style="${BTN};height:24px;padding:0 8px;font-size:12px;border:1px solid ${c.key === this.activeCat ? '#217346' : '#e2e4e7'};background:${c.key === this.activeCat ? '#e2efe6' : '#fff'};color:${c.key === this.activeCat ? '#217346' : '#475467'}">${c.name}</button>`,
    ).join('')
    box.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
      this.activeCat = (b as HTMLElement).dataset.cat as string
      this.renderCats(card); this.renderList(card)
    }))
  }

  private currentFns(): string[] {
    if (this.search) return FUNCTION_NAMES.filter((n) => n.includes(this.search.toUpperCase()))
    return FUNCTION_CATEGORIES.find((c) => c.key === this.activeCat)?.fns ?? []
  }

  private renderList(card: HTMLElement): void {
    const list = card.querySelector('[data-fnlist]') as HTMLElement
    if (!list) return
    const fns = this.currentFns()
    list.innerHTML = fns.length
      ? fns.map((n) => {
          const m = functionMeta(n)
          const on = n === this.selected
          return `<button data-fn="${n}" title="${esc(m.signature)}" style="display:block;width:100%;text-align:left;border:none;border-bottom:1px solid #f4f5f6;background:${on ? '#e2efe6' : '#fff'};cursor:pointer;padding:6px 10px;font:inherit"><b style="color:${on ? '#217346' : '#1f2329'}">${n}</b> <span style="color:#98a2b3;font-size:11px">${esc(m.signature.replace(n, '').replace(/^\(|\)$/g, ''))}</span></button>`
        }).join('')
      : `<div style="padding:14px;color:#98a2b3">无匹配函数</div>`
    list.querySelectorAll('[data-fn]').forEach((b) => b.addEventListener('click', () => {
      this.selected = (b as HTMLElement).dataset.fn as string
      this.argVals = []
      this.renderList(card); this.renderArgs(card)
    }))
  }

  private renderArgs(card: HTMLElement): void {
    const panel = card.querySelector('[data-argpanel]') as HTMLElement
    if (!panel) return
    if (!this.selected) {
      panel.innerHTML = `<div style="color:#98a2b3;padding-top:40px;text-align:center">← 从左侧选择一个函数</div>`
      return
    }
    const m = functionMeta(this.selected)
    // 参数输入:命名参数 + 可变参补 2 个空位
    const slots = [...m.args.map((a) => ({ label: a.label, optional: a.optional }))]
    if (m.variadic) { slots.push({ label: '值', optional: true }); slots.push({ label: '值', optional: true }) }
    panel.innerHTML =
      `<div style="font-size:15px;font-weight:600">${this.selected}</div>` +
      `<div style="color:#667085;font-size:12px;margin:2px 0 12px">${esc(m.signature)}</div>` +
      (slots.length
        ? slots.map((s, i) =>
            `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="flex:0 0 92px;color:${s.optional ? '#98a2b3' : '#475467'};text-align:right">${esc(s.label)}${s.optional ? '(可选)' : ''}</span>` +
            `<input data-arg="${i}" value="${esc(this.argVals[i] ?? '')}" placeholder="值 / 单元格 / 区域(如 A1:A9)" style="${IN};flex:1"></div>`,
          ).join('')
        : `<div style="color:#98a2b3;margin-bottom:12px">此函数无参数</div>`) +
      `<div style="margin-top:14px;padding-top:12px;border-top:1px solid #eef0f2">` +
        `<div style="display:flex;gap:8px"><span style="flex:0 0 92px;text-align:right;color:#475467">计算结果 =</span><span data-preview style="font-weight:600;color:#217346"></span></div>` +
        `<div style="display:flex;gap:8px;margin-top:6px"><span style="flex:0 0 92px;text-align:right;color:#98a2b3">公式</span><code data-formula style="color:#1f2329;word-break:break-all"></code></div>` +
      `</div>`
    panel.querySelectorAll('[data-arg]').forEach((inp) => inp.addEventListener('input', () => {
      const i = Number((inp as HTMLElement).dataset.arg)
      this.argVals[i] = (inp as HTMLInputElement).value
      this.updatePreview(card)
    }))
    this.updatePreview(card)
  }

  /** 拼出的公式:非空参数按序用逗号连接。 */
  private assembled(): string {
    const args = this.argVals.map((v) => (v ?? '').trim()).filter((v) => v !== '')
    return `=${this.selected}(${args.join(',')})`
  }

  private updatePreview(card: HTMLElement): void {
    const f = this.assembled()
    const fEl = card.querySelector('[data-formula]') as HTMLElement | null
    const pEl = card.querySelector('[data-preview]') as HTMLElement | null
    if (fEl) fEl.textContent = f
    if (pEl) {
      let text = ''
      try { text = this.o?.preview(f) ?? '' } catch { text = '#ERROR' }
      pEl.textContent = text || '(填入参数后预览)'
    }
  }

  close(): void {
    this.cleanup?.(); this.cleanup = null
    this.el?.remove(); this.el = null
    this.o = null; this.selected = ''; this.argVals = []
  }
  dispose(): void { this.close() }
}
