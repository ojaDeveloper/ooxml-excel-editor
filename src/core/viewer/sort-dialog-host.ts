/**
 * 自定义排序对话框(WPS「排序」多关键字,框架无关 plain DOM,三壳共用)。1.16.0。
 * 多行「列 + 升序/降序」条件,可加/删,确定即 sortByKeys(按顺序主/次关键字)。
 */
export interface SortDialogOptions {
  columns: { index: number; label: string }[]
  onApply: (keys: { col: number; dir: 'asc' | 'desc' }[]) => void
}

const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const PRIMARY = `${BTN};border:1px solid #1b7f4d;background:#21a366;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const SEL = 'height:28px;border:1px solid #d0d5dd;border-radius:4px;padding:0 6px;font:inherit'
const MINI = 'width:26px;height:26px;border:1px solid #d0d5dd;background:#fff;border-radius:4px;cursor:pointer;font:inherit;color:#475467'

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
}

export class SortDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private o!: SortDialogOptions
  private keys: { col: number; dir: 'asc' | 'desc' }[] = []

  show(opts: SortDialogOptions): void {
    if (typeof document === 'undefined' || !opts.columns.length) return
    this.close()
    this.o = opts
    this.keys = [{ col: opts.columns[0].index, dir: 'asc' }]

    const mask = document.createElement('div')
    mask.className = 'ooxml-sort-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-sort-card'
    card.style.cssText = "width:460px;max-width:94vw;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.5 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"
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
    const colOpts = (sel: number) => this.o.columns.map((c) => `<option value="${c.index}"${c.index === sel ? ' selected' : ''}>${esc(c.label)}</option>`).join('')
    const rows = this.keys.map((k, i) => [
      `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">`,
      `<span style="flex:0 0 52px;color:#475467">${i === 0 ? '主要' : '次要'}</span>`,
      `<select data-col="${i}" style="${SEL};flex:1">${colOpts(k.col)}</select>`,
      `<select data-dir="${i}" style="${SEL};width:88px"><option value="asc"${k.dir === 'asc' ? ' selected' : ''}>升序</option><option value="desc"${k.dir === 'desc' ? ' selected' : ''}>降序</option></select>`,
      `<button data-del="${i}" style="${MINI};color:#d92d20"${this.keys.length === 1 ? ' disabled' : ''}>✕</button>`,
      `</div>`,
    ].join('')).join('')
    card.innerHTML = [
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:13px 16px;border-bottom:1px solid #eef0f2;font-weight:600">',
      '<span>排序</span><button data-close style="border:0;background:none;font-size:20px;line-height:1;color:#8a8f98;cursor:pointer">×</button></div>',
      '<div style="padding:14px 16px">', rows,
      `<button data-add style="${PLAIN};height:28px;padding:0 12px;margin-top:2px">＋ 添加条件</button>`,
      '</div>',
      '<div style="display:flex;justify-content:flex-end;gap:8px;padding:12px 16px;background:#fafbfc;border-top:1px solid #eef0f2">',
      `<button data-cancel style="${PLAIN}">取消</button><button data-ok style="${PRIMARY}">确定</button>`,
      '</div>',
    ].join('')

    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-cancel]')?.addEventListener('click', () => this.close())
    card.querySelectorAll('[data-col]').forEach((s) => s.addEventListener('change', (e) => { this.keys[Number((s as HTMLElement).dataset.col)].col = Number((e.target as HTMLSelectElement).value) }))
    card.querySelectorAll('[data-dir]').forEach((s) => s.addEventListener('change', (e) => { this.keys[Number((s as HTMLElement).dataset.dir)].dir = (e.target as HTMLSelectElement).value as 'asc' | 'desc' }))
    card.querySelectorAll('[data-del]').forEach((btn) => btn.addEventListener('click', () => { this.keys.splice(Number((btn as HTMLElement).dataset.del), 1); this.render(card) }))
    card.querySelector('[data-add]')?.addEventListener('click', () => {
      const used = new Set(this.keys.map((k) => k.col))
      const next = this.o.columns.find((c) => !used.has(c.index)) ?? this.o.columns[0]
      this.keys.push({ col: next.index, dir: 'asc' }); this.render(card)
    })
    card.querySelector('[data-ok]')?.addEventListener('click', () => { this.o.onApply(this.keys.slice()); this.close() })
  }

  close(): void {
    this.cleanup?.()
    this.cleanup = null
    this.el?.remove()
    this.el = null
  }
  dispose(): void { this.close() }
}
