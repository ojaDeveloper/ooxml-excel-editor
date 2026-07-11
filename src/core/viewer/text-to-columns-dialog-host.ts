/**
 * 文本分列对话框(框架无关 DOM,三壳共用)。选分隔符(制表/逗号/分号/空格/自定义)→ 确定按分隔符把单列拆成多列。
 */
export interface TextToColumnsDialogOptions {
  onApply: (delimiter: string) => void
}

const IN = 'height:28px;padding:0 8px;border:1px solid #d0d5dd;border-radius:5px;font:inherit;outline:none;box-sizing:border-box'
const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const OK = `${BTN};border:none;background:#217346;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const PRESETS: [string, string][] = [['\t', '制表符 Tab'], [',', '逗号'], [';', '分号'], [' ', '空格']]

export class TextToColumnsDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null

  isOpen(): boolean { return this.el !== null }

  show(opts: TextToColumnsDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    const mask = document.createElement('div')
    mask.className = 'ooxml-t2c-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-t2c-card'
    card.style.cssText = "width:340px;max-width:92vw;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.7 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"
    card.innerHTML =
      `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eef0f2"><strong style="font-size:14px">文本分列(按分隔符)</strong><button data-close style="border:none;background:none;font-size:16px;cursor:pointer;color:#98a2b3">✕</button></div>` +
      `<div style="padding:12px 16px">` +
        `<div style="color:#475467;margin-bottom:8px">分隔符:</div>` +
        PRESETS.map(([v, l], i) => `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin-bottom:4px"><input type="radio" name="dv-delim" data-delim="${v === '\t' ? 'TAB' : v === ' ' ? 'SPACE' : v}"${i === 1 ? ' checked' : ''}> ${l}</label>`).join('') +
        `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin-top:2px"><input type="radio" name="dv-delim" data-delim="CUSTOM"> 其他 <input data-custom placeholder="自定义" maxlength="4" style="${IN};width:70px"></label>` +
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
      const checked = card.querySelector('[name="dv-delim"]:checked') as HTMLInputElement | null
      const tag = checked?.dataset.delim ?? ','
      const delim = tag === 'TAB' ? '\t' : tag === 'SPACE' ? ' ' : tag === 'CUSTOM' ? ((card.querySelector('[data-custom]') as HTMLInputElement).value || '') : tag
      if (delim) opts.onApply(delim)
      this.close()
    })
  }

  close(): void {
    this.cleanup?.(); this.cleanup = null
    this.el?.remove(); this.el = null
  }
  dispose(): void { this.close() }
}
