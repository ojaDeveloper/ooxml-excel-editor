/**
 * "图片较大 → 是否压缩" 提示框(框架无关 plain DOM,三壳共用 —— 同 number-format/paste-config 模式)。
 * 插入超大图(默认 > 1MB)前弹此框:压缩 / 保持原图 / 取消。mask+card 挂 body,Escape/backdrop = 取消。
 */
export interface ImageOversizeDialogOptions {
  count: number
  totalBytes: number
  onCompress: () => void
  onKeep: () => void
  onCancel: () => void
}

const BTN = 'height:32px;padding:0 16px;border-radius:6px;cursor:pointer;font:inherit'
const PRIMARY = `${BTN};border:1px solid #1b7f4d;background:#21a366;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`

function mb(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`
}

export class ImageOversizeDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null

  show(opts: ImageOversizeDialogOptions): void {
    if (typeof document === 'undefined') { opts.onKeep(); return } // 非浏览器:默认保持原图
    this.close()
    let done = false
    const finish = (fn: () => void) => { if (done) return; done = true; this.close(); fn() }

    const mask = document.createElement('div')
    mask.className = 'ooxml-image-oversize-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center'
    const card = document.createElement('div')
    card.className = 'ooxml-image-oversize-card'
    card.style.cssText = "width:400px;max-width:94vw;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.6 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329;overflow:hidden"
    const plural = opts.count > 1 ? `${opts.count} 张图片共 ` : '图片'
    card.innerHTML = [
      '<div style="padding:16px 18px 8px;font-weight:600;font-size:15px">图片较大</div>',
      `<div style="padding:0 18px 16px;color:#475467">${plural}<b>${mb(opts.totalBytes)}</b>,是否压缩以减小体积?<div style="color:#98a2b3;font-size:12px;margin-top:6px">压缩:等比缩到最长边 ≤ 1600px、重编码;保持原图:按原始文件插入。</div></div>`,
      '<div style="display:flex;justify-content:flex-end;gap:8px;padding:12px 18px;background:#fafbfc;border-top:1px solid #eef0f2">',
      `<button data-cancel style="${PLAIN}">取消</button>`,
      `<button data-keep style="${PLAIN}">保持原图</button>`,
      `<button data-compress style="${PRIMARY}">压缩</button>`,
      '</div>',
    ].join('')
    mask.appendChild(card)
    document.body.appendChild(mask)
    this.el = mask

    card.querySelector('[data-compress]')?.addEventListener('click', () => finish(opts.onCompress))
    card.querySelector('[data-keep]')?.addEventListener('click', () => finish(opts.onKeep))
    card.querySelector('[data-cancel]')?.addEventListener('click', () => finish(opts.onCancel))
    mask.addEventListener('mousedown', (e) => { if (e.target === mask) finish(opts.onCancel) })
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(opts.onCancel) }
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => document.removeEventListener('keydown', onKey, true)
  }

  close(): void {
    this.cleanup?.()
    this.cleanup = null
    this.el?.remove()
    this.el = null
  }
  dispose(): void { this.close() }
}
