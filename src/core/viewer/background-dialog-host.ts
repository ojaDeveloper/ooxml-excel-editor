/**
 * 背景 / 水印对话框(框架无关 plain DOM,三壳共用)。1.16.0 页面选项卡。
 *  - 背景图片(WPS「背景」):选图片 → 平铺画在网格后;导出经 zip 注入 sheet <picture>。
 *  - 文字水印(WPS「水印」):文字 + 字号 + 透明度 + 颜色 + 角度,半透明旋转平铺;**仅屏幕显示,不导出**。
 */
import type { SheetBackground, WatermarkModel } from '../model/types'

export interface BackgroundDialogOptions {
  background?: SheetBackground
  watermark?: WatermarkModel
  /** 传 undefined = 清除背景。 */
  onApplyBackground: (bg: SheetBackground | undefined) => void
  /** 传 undefined = 清除水印。 */
  onApplyWatermark: (wm: WatermarkModel | undefined) => void
}

const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const PRIMARY = `${BTN};border:1px solid #1b7f4d;background:#21a366;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const IN = 'height:28px;border:1px solid #d0d5dd;border-radius:4px;padding:0 6px;font:inherit'

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
}

export class BackgroundDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private o!: BackgroundDialogOptions
  private bg?: SheetBackground
  private wm: WatermarkModel = { text: '', fontSize: 48, opacity: 0.12, color: '#888888', angle: -30 }

  show(opts: BackgroundDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    this.o = opts
    this.bg = opts.background ? { ...opts.background } : undefined
    this.wm = { text: '', fontSize: 48, opacity: 0.12, color: '#888888', angle: -30, ...(opts.watermark || {}) }

    const mask = document.createElement('div')
    mask.className = 'ooxml-background-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-background-card'
    card.style.cssText = "width:440px;max-width:94vw;max-height:90vh;overflow:auto;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.5 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"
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
    const wm = this.wm
    const bgPreview = this.bg?.src ? `<img src="${esc(this.bg.src)}" style="max-width:80px;max-height:44px;border:1px solid #eef0f2;border-radius:4px;vertical-align:middle">` : '<span style="color:#98a2b3">未设置</span>'
    card.innerHTML = [
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:13px 16px;border-bottom:1px solid #eef0f2;font-weight:600">',
      '<span>背景 / 水印</span><button data-close style="border:0;background:none;font-size:20px;line-height:1;color:#8a8f98;cursor:pointer">×</button></div>',
      '<div style="padding:14px 16px">',
      // 背景图片
      '<div style="font-weight:600;margin-bottom:6px">工作表背景图片</div>',
      `<div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">${bgPreview}<button data-bg-pick style="${PLAIN};height:28px;padding:0 12px">选择图片…</button>${this.bg ? '<button data-bg-clr style="' + PLAIN + ';height:28px;padding:0 10px">清除</button>' : ''}</div>`,
      '<div style="height:1px;background:#eef0f2;margin:6px 0 12px"></div>',
      // 水印
      '<div style="font-weight:600;margin-bottom:6px">文字水印 <span style="font-weight:400;color:#98a2b3;font-size:12px">(仅屏幕显示,不导出)</span></div>',
      `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="flex:0 0 48px;color:#475467">文字</span><input data-wm-text value="${esc(wm.text || '')}" placeholder="如 机密 / DRAFT" style="${IN};flex:1"></div>`,
      `<div style="display:flex;flex-wrap:wrap;gap:8px 14px;margin-bottom:6px">`,
      `<label style="display:inline-flex;align-items:center;gap:4px">字号<input data-wm-size type="number" min="12" max="200" value="${wm.fontSize}" style="${IN};width:60px"></label>`,
      `<label style="display:inline-flex;align-items:center;gap:4px">角度<input data-wm-angle type="number" min="-90" max="90" value="${wm.angle}" style="${IN};width:56px"></label>`,
      `<label style="display:inline-flex;align-items:center;gap:4px">透明<input data-wm-op type="range" min="3" max="60" value="${Math.round((wm.opacity ?? 0.12) * 100)}"></label>`,
      `<label style="display:inline-flex;align-items:center;gap:4px">颜色<input data-wm-color type="color" value="${wm.color || '#888888'}"></label>`,
      `</div>`,
      '</div>',
      '<div style="display:flex;justify-content:space-between;gap:8px;padding:12px 16px;background:#fafbfc;border-top:1px solid #eef0f2">',
      `<button data-wm-clr style="${PLAIN}">清除水印</button><div style="display:flex;gap:8px"><button data-cancel style="${PLAIN}">取消</button><button data-ok style="${PRIMARY}">确定</button></div>`,
      '</div>',
    ].join('')

    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-cancel]')?.addEventListener('click', () => this.close())
    // 背景选图
    card.querySelector('[data-bg-pick]')?.addEventListener('click', () => {
      const inp = document.createElement('input')
      inp.type = 'file'; inp.accept = 'image/*'
      inp.onchange = () => {
        const f = inp.files?.[0]
        if (!f) return
        const rd = new FileReader()
        rd.onload = () => { this.bg = { src: String(rd.result), mime: f.type }; this.render(card) }
        rd.readAsDataURL(f)
      }
      inp.click()
    })
    card.querySelector('[data-bg-clr]')?.addEventListener('click', () => { this.bg = undefined; this.render(card) })
    // 水印字段(即时收集到 this.wm)
    card.querySelector('[data-wm-text]')?.addEventListener('input', (e) => { this.wm.text = (e.target as HTMLInputElement).value })
    card.querySelector('[data-wm-size]')?.addEventListener('change', (e) => { this.wm.fontSize = Math.max(12, Math.min(200, Number((e.target as HTMLInputElement).value) || 48)) })
    card.querySelector('[data-wm-angle]')?.addEventListener('change', (e) => { this.wm.angle = Math.max(-90, Math.min(90, Number((e.target as HTMLInputElement).value) || 0)) })
    card.querySelector('[data-wm-op]')?.addEventListener('input', (e) => { this.wm.opacity = Number((e.target as HTMLInputElement).value) / 100 })
    card.querySelector('[data-wm-color]')?.addEventListener('input', (e) => { this.wm.color = (e.target as HTMLInputElement).value })
    card.querySelector('[data-wm-clr]')?.addEventListener('click', () => { this.o.onApplyWatermark(undefined); this.wm.text = ''; this.render(card) })
    card.querySelector('[data-ok]')?.addEventListener('click', () => {
      this.o.onApplyBackground(this.bg)
      this.o.onApplyWatermark(this.wm.text.trim() ? this.wm : undefined)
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
