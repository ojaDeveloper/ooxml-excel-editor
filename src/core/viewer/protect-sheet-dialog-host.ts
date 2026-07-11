/**
 * 保护工作表对话框(审阅选项卡;框架无关 DOM,三壳共用)。1.16.0
 * - protect 模式:输密码(两次)+ 勾选「允许此工作表的所有用户进行」项 → onApply({password, allow})。
 * - unprotect 模式:表已保护时点「保护工作表」→ 输密码解除 → onUnprotect(typedPassword)(控制器校验)。
 */
import type { SheetProtectionAllow } from '../model/types'

export interface ProtectSheetProtectPayload {
  password: string
  allow: SheetProtectionAllow
}
export interface ProtectSheetDialogOptions {
  mode: 'protect' | 'unprotect'
  /** unprotect 模式:是否设了密码(true → 显示密码框) */
  hasPassword?: boolean
  onApply?: (payload: ProtectSheetProtectPayload) => void
  onUnprotect?: (typedPassword: string) => void
}

const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const OK = `${BTN};border:none;background:#217346;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const INP = 'width:100%;box-sizing:border-box;height:30px;padding:0 10px;border:1px solid #d0d5dd;border-radius:5px;font:inherit'

/** 允许项(key + 中文标签 + 默认勾选) */
const ALLOW_ITEMS: { key: keyof SheetProtectionAllow; label: string; def: boolean }[] = [
  { key: 'selectLockedCells', label: '选定锁定单元格', def: true },
  { key: 'selectUnlockedCells', label: '选定未锁定的单元格', def: true },
  { key: 'formatCells', label: '设置单元格格式', def: false },
  { key: 'formatColumns', label: '设置列格式', def: false },
  { key: 'formatRows', label: '设置行格式', def: false },
  { key: 'insertColumns', label: '插入列', def: false },
  { key: 'insertRows', label: '插入行', def: false },
  { key: 'deleteColumns', label: '删除列', def: false },
  { key: 'deleteRows', label: '删除行', def: false },
  { key: 'sort', label: '排序', def: false },
  { key: 'autoFilter', label: '使用自动筛选', def: false },
]

export class ProtectSheetDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null

  isOpen(): boolean { return this.el !== null }

  show(opts: ProtectSheetDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    const mask = document.createElement('div')
    mask.className = 'ooxml-protectsheet-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-protectsheet-card'
    card.style.cssText = "width:360px;max-width:92vw;max-height:88vh;overflow:auto;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.6 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"

    if (opts.mode === 'unprotect') {
      card.innerHTML =
        `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eef0f2"><strong style="font-size:14px">撤销工作表保护</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
        `<div style="padding:14px 16px">` +
          (opts.hasPassword
            ? `<div style="margin-bottom:6px;color:#475467">密码:</div><input type="password" data-pwd style="${INP}" autofocus>`
            : `<div style="color:#475467">确定要撤销对该工作表的保护吗?</div>`) +
        `</div>` +
        `<div style="display:flex;justify-content:flex-end;gap:10px;padding:12px 16px;border-top:1px solid #eef0f2"><button data-cancel style="${PLAIN}">取消</button><button data-ok style="${OK}">确定</button></div>`
    } else {
      card.innerHTML =
        `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eef0f2"><strong style="font-size:14px">保护工作表</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
        `<div style="padding:12px 16px">` +
          `<div style="margin-bottom:6px;color:#475467">取消工作表保护时使用的密码(可选):</div>` +
          `<input type="password" data-pwd style="${INP};margin-bottom:8px" placeholder="密码" autofocus>` +
          `<input type="password" data-pwd2 style="${INP}" placeholder="再次输入密码">` +
          `<div data-err style="color:#d92d20;min-height:16px;margin-top:4px;font-size:12px"></div>` +
          `<div style="margin:6px 0;color:#475467">允许此工作表的所有用户进行:</div>` +
          `<div style="border:1px solid #eef0f2;border-radius:6px;max-height:200px;overflow:auto;padding:4px">` +
            ALLOW_ITEMS.map((it) => `<label style="display:flex;align-items:center;gap:6px;padding:4px 8px;cursor:pointer"><input type="checkbox" data-allow="${it.key}"${it.def ? ' checked' : ''}> ${it.label}</label>`).join('') +
          `</div>` +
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
      const pwd = (card.querySelector('[data-pwd]') as HTMLInputElement).value
      const pwd2 = (card.querySelector('[data-pwd2]') as HTMLInputElement).value
      if (pwd !== pwd2) {
        const err = card.querySelector('[data-err]') as HTMLElement
        if (err) err.textContent = '两次输入的密码不一致。'
        return
      }
      const allow: SheetProtectionAllow = {}
      for (const it of ALLOW_ITEMS) {
        const cb = card.querySelector(`[data-allow="${it.key}"]`) as HTMLInputElement | null
        if (cb?.checked) allow[it.key] = true
      }
      opts.onApply?.({ password: pwd, allow })
      this.close()
    })
  }

  close(): void {
    this.cleanup?.(); this.cleanup = null
    this.el?.remove(); this.el = null
  }
  dispose(): void { this.close() }
}
