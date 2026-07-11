/**
 * 删除重复项对话框(框架无关 DOM,三壳共用)。勾选按哪些列判重 + 数据是否含标题行 → 确定删重复行。
 */
export interface RemoveDuplicatesDialogOptions {
  /** 选区各列 + 标签(表头文本或列字母) */
  columns: { index: number; label: string }[]
  onApply: (keyCols: number[], hasHeader: boolean) => void
}

const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const OK = `${BTN};border:none;background:#217346;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
function esc(s: string): string { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string) }

export class RemoveDuplicatesDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null

  isOpen(): boolean { return this.el !== null }

  show(opts: RemoveDuplicatesDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    const mask = document.createElement('div')
    mask.className = 'ooxml-removedup-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-removedup-card'
    card.style.cssText = "width:360px;max-width:92vw;max-height:88vh;overflow:auto;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.6 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"
    card.innerHTML =
      `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eef0f2"><strong style="font-size:14px">删除重复项</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
      `<div style="padding:12px 16px">` +
        `<label style="display:flex;align-items:center;gap:6px;margin-bottom:10px;cursor:pointer"><input type="checkbox" data-header checked> 数据包含标题</label>` +
        `<div style="color:#475467;margin-bottom:6px">按下列列判断重复:</div>` +
        `<div style="border:1px solid #eef0f2;border-radius:6px;max-height:220px;overflow:auto;padding:4px">` +
          opts.columns.map((c) => `<label style="display:flex;align-items:center;gap:6px;padding:5px 8px;cursor:pointer"><input type="checkbox" data-col="${c.index}" checked> ${esc(c.label)}</label>`).join('') +
        `</div>` +
      `</div>` +
      `<div style="display:flex;justify-content:flex-end;gap:10px;padding:12px 16px;border-top:1px solid #eef0f2"><button data-cancel style="${PLAIN}">取消</button><button data-ok style="${OK}">确定</button></div>`
    mask.appendChild(card)
    document.body.appendChild(mask)
    this.el = mask
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.close() }
    mask.addEventListener('mousedown', (e) => { if (e.target === mask) this.close() })
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => document.removeEventListener('keydown', onKey, true)
    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-cancel]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-ok]')?.addEventListener('click', () => {
      const hasHeader = (card.querySelector('[data-header]') as HTMLInputElement).checked
      const keyCols = Array.from(card.querySelectorAll('[data-col]')).filter((c) => (c as HTMLInputElement).checked).map((c) => Number((c as HTMLElement).dataset.col))
      opts.onApply(keyCols, hasHeader)
      this.close()
    })
  }

  close(): void {
    this.cleanup?.(); this.cleanup = null
    this.el?.remove(); this.el = null
  }
  dispose(): void { this.close() }
}
