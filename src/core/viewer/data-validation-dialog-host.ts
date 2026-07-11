/**
 * 数据有效性对话框(框架无关 DOM,三壳共用 —— 同 conditional-format-dialog-host 模式)。
 * 类型(列表/整数/小数/日期/时间/文本长度/自定义)+ 运算符 + 操作数 / 列表来源 / 自定义公式
 * + 允许空值 + 出错警告(停止/警告/信息)+ 输入提示。确定 → onApply(规则|null[清除])。
 */
import type { DataValidationRule } from '../model/types'

type DvType = DataValidationRule['type']
type DvOp = NonNullable<DataValidationRule['operator']>
export type DvRuleNoRange = Omit<DataValidationRule, 'range'>

export interface DataValidationDialogOptions {
  presetType?: DvType
  current?: DataValidationRule | null
  onApply: (rule: DvRuleNoRange | null) => void
}

const IN = 'height:28px;padding:0 8px;border:1px solid #d0d5dd;border-radius:5px;font:inherit;outline:none;box-sizing:border-box'
const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const OK = `${BTN};border:none;background:#217346;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const TYPES: [DvType, string][] = [['list', '列表'], ['whole', '整数'], ['decimal', '小数'], ['date', '日期'], ['time', '时间'], ['textLength', '文本长度'], ['custom', '自定义']]
const OPS: [DvOp, string][] = [['between', '介于'], ['notBetween', '未介于'], ['equal', '等于'], ['notEqual', '不等于'], ['greaterThan', '大于'], ['lessThan', '小于'], ['greaterThanOrEqual', '大于或等于'], ['lessThanOrEqual', '小于或等于']]
const twoOperand = (op: DvOp) => op === 'between' || op === 'notBetween'

function esc(s: string): string { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string) }

export class DataValidationDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private o: DataValidationDialogOptions | null = null
  private type: DvType = 'list'
  private op: DvOp = 'between'
  private f1 = ''
  private f2 = ''
  private listSrc = ''
  private custom = ''
  private allowBlank = true
  private showErr = true
  private errStyle: 'stop' | 'warning' | 'information' = 'stop'
  private errMsg = ''

  isOpen(): boolean { return this.el !== null }

  show(opts: DataValidationDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    this.o = opts
    const c = opts.current
    this.type = opts.presetType ?? c?.type ?? 'list'
    this.op = c?.operator ?? 'between'
    this.f1 = c ? String(c.formulae?.[0] ?? '') : ''
    this.f2 = c ? String(c.formulae?.[1] ?? '') : ''
    this.listSrc = c?.type === 'list' ? (c.options ?? []).join(',') : ''
    this.custom = c?.type === 'custom' ? String(c.formulae?.[0] ?? '') : ''
    this.allowBlank = c?.allowBlank ?? true
    this.showErr = c?.showErrorMessage ?? true
    this.errStyle = c?.errorStyle ?? 'stop'
    this.errMsg = c?.error ?? ''

    const mask = document.createElement('div')
    mask.className = 'ooxml-datavalid-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-datavalid-card'
    card.style.cssText = "width:460px;max-width:94vw;max-height:90vh;overflow:auto;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.6 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"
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
    const row = (label: string, inner: string) => `<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px"><span style="flex:0 0 72px;color:#475467">${label}</span><div style="flex:1">${inner}</div></div>`
    const sel = (val: string, opts: [string, string][], attr: string) => `<select ${attr} style="${IN};width:100%">${opts.map(([v, l]) => `<option value="${v}"${v === val ? ' selected' : ''}>${l}</option>`).join('')}</select>`
    // 按类型显不同的操作数区
    let operandArea = ''
    if (this.type === 'list') operandArea = row('来源', `<input data-list value="${esc(this.listSrc)}" placeholder="逗号分隔:苹果,香蕉,橙子" style="${IN};width:100%">`)
    else if (this.type === 'custom') operandArea = row('公式', `<input data-custom value="${esc(this.custom)}" placeholder="=A1>0" style="${IN};width:100%">`)
    else {
      operandArea = row('数据', sel(this.op, OPS, 'data-op')) +
        (twoOperand(this.op)
          ? row('最小值', `<input data-f1 value="${esc(this.f1)}" style="${IN};width:100%">`) + row('最大值', `<input data-f2 value="${esc(this.f2)}" style="${IN};width:100%">`)
          : row('值', `<input data-f1 value="${esc(this.f1)}" style="${IN};width:100%">`))
    }
    card.innerHTML =
      `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eef0f2"><strong style="font-size:14px">数据有效性</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
      `<div style="padding:14px 16px">` +
        row('允许', sel(this.type, TYPES, 'data-type')) +
        operandArea +
        `<label style="display:flex;align-items:center;gap:6px;margin:4px 0 12px;cursor:pointer"><input type="checkbox" data-blank${this.allowBlank ? ' checked' : ''}> 允许空值</label>` +
        `<div style="border-top:1px solid #eef0f2;padding-top:10px">` +
          `<label style="display:flex;align-items:center;gap:6px;margin-bottom:8px;cursor:pointer"><input type="checkbox" data-showerr${this.showErr ? ' checked' : ''}> 输入无效数据时显示出错警告</label>` +
          row('样式', sel(this.errStyle, [['stop', '停止'], ['warning', '警告'], ['information', '信息']], 'data-errstyle')) +
          row('错误信息', `<input data-errmsg value="${esc(this.errMsg)}" placeholder="(可选)" style="${IN};width:100%">`) +
        `</div>` +
      `</div>` +
      `<div style="display:flex;justify-content:space-between;gap:10px;padding:12px 16px;border-top:1px solid #eef0f2">` +
        `<button data-clear style="${PLAIN}">全部清除</button>` +
        `<div style="display:flex;gap:10px"><button data-cancel style="${PLAIN}">取消</button><button data-ok style="${OK}">确定</button></div>` +
      `</div>`

    // 事件
    const get = (s: string) => card.querySelector(s) as HTMLInputElement | HTMLSelectElement | null
    get('[data-type]')?.addEventListener('change', (e) => { this.type = (e.target as HTMLSelectElement).value as DvType; this.render(card) })
    get('[data-op]')?.addEventListener('change', (e) => { this.op = (e.target as HTMLSelectElement).value as DvOp; this.render(card) })
    get('[data-f1]')?.addEventListener('input', (e) => { this.f1 = (e.target as HTMLInputElement).value })
    get('[data-f2]')?.addEventListener('input', (e) => { this.f2 = (e.target as HTMLInputElement).value })
    get('[data-list]')?.addEventListener('input', (e) => { this.listSrc = (e.target as HTMLInputElement).value })
    get('[data-custom]')?.addEventListener('input', (e) => { this.custom = (e.target as HTMLInputElement).value })
    get('[data-blank]')?.addEventListener('change', (e) => { this.allowBlank = (e.target as HTMLInputElement).checked })
    get('[data-showerr]')?.addEventListener('change', (e) => { this.showErr = (e.target as HTMLInputElement).checked })
    get('[data-errstyle]')?.addEventListener('change', (e) => { this.errStyle = (e.target as HTMLSelectElement).value as 'stop' | 'warning' | 'information' })
    get('[data-errmsg]')?.addEventListener('input', (e) => { this.errMsg = (e.target as HTMLInputElement).value })
    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-cancel]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-clear]')?.addEventListener('click', () => { this.o?.onApply(null); this.close() })
    card.querySelector('[data-ok]')?.addEventListener('click', () => { this.o?.onApply(this.buildRule()); this.close() })
  }

  private buildRule(): DvRuleNoRange {
    const options = this.type === 'list' ? this.listSrc.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : undefined
    const formulae: (string | number)[] =
      this.type === 'list' ? []
        : this.type === 'custom' ? [this.custom]
          : twoOperand(this.op) ? [this.f1, this.f2] : [this.f1]
    return {
      type: this.type,
      operator: this.type === 'list' || this.type === 'custom' ? undefined : this.op,
      formulae,
      options,
      allowBlank: this.allowBlank,
      showErrorMessage: this.showErr,
      errorStyle: this.showErr ? this.errStyle : undefined,
      error: this.showErr && this.errMsg ? this.errMsg : undefined,
    }
  }

  close(): void {
    this.cleanup?.(); this.cleanup = null
    this.el?.remove(); this.el = null
    this.o = null
  }
  dispose(): void { this.close() }
}
