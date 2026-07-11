/**
 * 保护工作簿对话框(审阅选项卡;框架无关 DOM,三壳共用)。1.16.0
 * - protect 模式:勾选「结构」(禁增删/移动/重命名工作表)+ 可选密码 → onApply({lockStructure, password})。
 * - unprotect 模式:已保护时点「保护工作簿」→ 输密码解除 → onUnprotect(typedPassword)。
 */
export interface ProtectWorkbookProtectPayload {
  lockStructure: boolean
  password: string
}
export interface ProtectWorkbookDialogOptions {
  mode: 'protect' | 'unprotect'
  hasPassword?: boolean
  onApply?: (payload: ProtectWorkbookProtectPayload) => void
  onUnprotect?: (typedPassword: string) => void
}

const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const OK = `${BTN};border:none;background:#217346;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const INP = 'width:100%;box-sizing:border-box;height:30px;padding:0 10px;border:1px solid #d0d5dd;border-radius:5px;font:inherit'

export class ProtectWorkbookDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null

  isOpen(): boolean { return this.el !== null }

  show(opts: ProtectWorkbookDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    const mask = document.createElement('div')
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.style.cssText = "width:340px;max-width:92vw;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.6 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"

    if (opts.mode === 'unprotect') {
      card.innerHTML =
        `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eef0f2"><strong style="font-size:14px">撤销工作簿保护</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
        `<div style="padding:14px 16px">` +
          (opts.hasPassword
            ? `<div style="margin-bottom:6px;color:#475467">密码:</div><input type="password" data-pwd style="${INP}" autofocus>`
            : `<div style="color:#475467">确定要撤销对该工作簿的保护吗?</div>`) +
        `</div>` +
        `<div style="display:flex;justify-content:flex-end;gap:10px;padding:12px 16px;border-top:1px solid #eef0f2"><button data-cancel style="${PLAIN}">取消</button><button data-ok style="${OK}">确定</button></div>`
    } else {
      card.innerHTML =
        `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eef0f2"><strong style="font-size:14px">保护工作簿结构</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
        `<div style="padding:12px 16px">` +
          `<label style="display:flex;align-items:center;gap:6px;margin-bottom:10px;cursor:pointer"><input type="checkbox" data-struct checked> 结构(禁止增删、移动、重命名工作表)</label>` +
          `<div style="margin-bottom:6px;color:#475467">密码(可选):</div>` +
          `<input type="password" data-pwd style="${INP}" placeholder="密码" autofocus>` +
        `</div>` +
        `<div style="display:flex;justify-content:flex-end;gap:10px;padding:12px 16px;border-top:1px solid #eef0f2"><button data-cancel style="${PLAIN}">取消</button><button data-ok style="${OK}">确定</button></div>`
    }

    mask.appendChild(card)
    document.body.appendChild(mask)
    this.el = mask
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.close() }
    mask.addEventListener('mousedown', (e) => { if (e.target === mask) this.close() })
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => document.removeEventListener('keydown', onKey, true)
    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-cancel]')?.addEventListener('click', () => this.close())
    ;(card.querySelector('[data-pwd]') as HTMLInputElement | null)?.focus()

    card.querySelector('[data-ok]')?.addEventListener('click', () => {
      if (opts.mode === 'unprotect') {
        const typed = (card.querySelector('[data-pwd]') as HTMLInputElement | null)?.value ?? ''
        opts.onUnprotect?.(typed)
        this.close()
        return
      }
      const lockStructure = (card.querySelector('[data-struct]') as HTMLInputElement).checked
      const password = (card.querySelector('[data-pwd]') as HTMLInputElement).value
      opts.onApply?.({ lockStructure, password })
      this.close()
    })
  }

  close(): void {
    this.cleanup?.(); this.cleanup = null
    this.el?.remove(); this.el = null
  }
  dispose(): void { this.close() }
}
