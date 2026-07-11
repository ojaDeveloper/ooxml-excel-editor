/**
 * 允许编辑区域对话框(审阅选项卡「允许编辑区域」;框架无关 DOM,三壳共用)。1.16.0
 * 管理「保护工作表时仍可编辑」的例外区域列表:列出现有 → 新建(名称 + 引用 + 可选密码)→ 删除 → 确定。
 * 纯字符串引用(如 "A1:C3"),range↔ref 转换由控制器负责。
 */
export interface AllowEditRangeRow {
  name: string
  ref: string
  password?: string
}
export interface AllowEditRangesDialogOptions {
  ranges: AllowEditRangeRow[]
  /** 新建行默认引用(= 当前选区) */
  defaultRef: string
  onApply: (list: AllowEditRangeRow[]) => void
}

const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const OK = `${BTN};border:none;background:#217346;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const SM = 'height:26px;padding:0 8px;border:1px solid #d0d5dd;border-radius:4px;font:inherit;box-sizing:border-box'
function esc(s: string): string { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string) }

export class AllowEditRangesDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private rows: AllowEditRangeRow[] = []

  isOpen(): boolean { return this.el !== null }

  show(opts: AllowEditRangesDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    this.rows = opts.ranges.map((r) => ({ ...r }))
    const mask = document.createElement('div')
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.style.cssText = "width:440px;max-width:94vw;max-height:88vh;overflow:auto;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.6 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"
    card.innerHTML =
      `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eef0f2"><strong style="font-size:14px">允许用户编辑区域</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
      `<div style="padding:12px 16px">` +
        `<div style="color:#475467;margin-bottom:6px">工作表受保护时,可编辑的区域:</div>` +
        `<div data-list style="border:1px solid #eef0f2;border-radius:6px;min-height:80px;max-height:220px;overflow:auto"></div>` +
        `<div style="display:flex;gap:6px;align-items:center;margin-top:10px;flex-wrap:wrap">` +
          `<input data-name style="${SM};flex:1;min-width:80px" placeholder="标题">` +
          `<input data-ref style="${SM};width:110px" placeholder="引用 A1:C3" value="${esc(opts.defaultRef)}">` +
          `<input data-pwd type="password" style="${SM};width:90px" placeholder="密码(可选)">` +
          `<button data-add style="${PLAIN};height:26px">添加</button>` +
        `</div>` +
      `</div>` +
      `<div style="display:flex;justify-content:flex-end;gap:10px;padding:12px 16px;border-top:1px solid #eef0f2"><button data-cancel style="${PLAIN}">取消</button><button data-ok style="${OK}">确定</button></div>`
    mask.appendChild(card)
    document.body.appendChild(mask)
    this.el = mask

    const listEl = card.querySelector('[data-list]') as HTMLElement
    const renderList = () => {
      listEl.innerHTML = this.rows.length
        ? this.rows.map((r, i) => `<div style="display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid #f2f4f7"><span style="flex:1;font-weight:500">${esc(r.name || '区域')}</span><span style="color:#475467">${esc(r.ref)}</span>${r.password ? '<span title="有密码" style="color:#98a2b3">🔒</span>' : ''}<button data-del="${i}" style="border:none;background:none;color:#d92d20;cursor:pointer">删除</button></div>`).join('')
        : `<div style="padding:16px;text-align:center;color:#98a2b3">暂无区域</div>`
      listEl.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
        this.rows.splice(Number((b as HTMLElement).dataset.del), 1)
        renderList()
      }))
    }
    renderList()

    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.close() }
    mask.addEventListener('mousedown', (e) => { if (e.target === mask) this.close() })
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => document.removeEventListener('keydown', onKey, true)
    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-cancel]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-add]')?.addEventListener('click', () => {
      const ref = (card.querySelector('[data-ref]') as HTMLInputElement).value.trim()
      if (!ref) return
      const name = (card.querySelector('[data-name]') as HTMLInputElement).value.trim() || `区域${this.rows.length + 1}`
      const password = (card.querySelector('[data-pwd]') as HTMLInputElement).value
      this.rows.push({ name, ref, ...(password ? { password } : {}) })
      ;(card.querySelector('[data-name]') as HTMLInputElement).value = ''
      ;(card.querySelector('[data-pwd]') as HTMLInputElement).value = ''
      renderList()
    })
    card.querySelector('[data-ok]')?.addEventListener('click', () => {
      opts.onApply(this.rows.map((r) => ({ ...r })))
      this.close()
    })
  }

  close(): void {
    this.cleanup?.(); this.cleanup = null
    this.el?.remove(); this.el = null
  }
  dispose(): void { this.close() }
}
