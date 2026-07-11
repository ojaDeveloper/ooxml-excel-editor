/**
 * 序列对话框(WPS「序列」,框架无关 plain DOM,三壳共用)。1.16.0。
 * 类型(等差/等比/日期)+ 日期单位(日/工作日/月/年)+ 步长 + 终止值 → 确定即 fillSeries。
 */
import type { SeriesSpec } from '../edit/autofill'

export interface SeriesDialogOptions {
  onApply: (spec: SeriesSpec) => void
}

const BTN = 'height:30px;padding:0 14px;border-radius:5px;cursor:pointer;font:inherit'
const PRIMARY = `${BTN};border:1px solid #1b7f4d;background:#21a366;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const IN = 'height:28px;border:1px solid #d0d5dd;border-radius:4px;padding:0 6px;font:inherit;width:96px'

export class SeriesDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private o!: SeriesDialogOptions
  private spec: SeriesSpec = { type: 'linear', step: 1, dateUnit: 'day' }

  show(opts: SeriesDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    this.o = opts
    this.spec = { type: 'linear', step: 1, dateUnit: 'day' }

    const mask = document.createElement('div')
    mask.className = 'ooxml-series-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-series-card'
    card.style.cssText = "width:380px;max-width:94vw;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.5 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329"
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
    const sp = this.spec
    const row = (label: string, inner: string) => `<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px"><span style="flex:0 0 64px;color:#475467">${label}</span>${inner}</div>`
    const typeRadio = (v: SeriesSpec['type'], lb: string) => `<label style="margin-right:14px;cursor:pointer"><input type="radio" name="stype" data-type="${v}"${sp.type === v ? ' checked' : ''}> ${lb}</label>`
    const unitOpt = (v: NonNullable<SeriesSpec['dateUnit']>, lb: string) => `<option value="${v}"${sp.dateUnit === v ? ' selected' : ''}>${lb}</option>`
    card.innerHTML = [
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:13px 16px;border-bottom:1px solid #eef0f2;font-weight:600">',
      '<span>序列</span><button data-close style="border:0;background:none;font-size:20px;line-height:1;color:#8a8f98;cursor:pointer">×</button></div>',
      '<div style="padding:14px 16px">',
      row('类型', typeRadio('linear', '等差序列') + typeRadio('growth', '等比序列') + typeRadio('date', '日期')),
      sp.type === 'date' ? row('日期单位', `<select data-unit style="${IN};width:110px">${unitOpt('day', '日')}${unitOpt('weekday', '工作日')}${unitOpt('month', '月')}${unitOpt('year', '年')}</select>`) : '',
      row('步长值', `<input data-step type="number" value="${sp.step}" style="${IN}">`),
      row('终止值', `<input data-stop type="number" placeholder="可选" style="${IN}">`),
      '</div>',
      '<div style="display:flex;justify-content:flex-end;gap:8px;padding:12px 16px;background:#fafbfc;border-top:1px solid #eef0f2">',
      `<button data-cancel style="${PLAIN}">取消</button><button data-ok style="${PRIMARY}">确定</button>`,
      '</div>',
    ].join('')

    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-cancel]')?.addEventListener('click', () => this.close())
    card.querySelectorAll('[data-type]').forEach((r) => r.addEventListener('change', () => { this.spec.type = (r as HTMLElement).dataset.type as SeriesSpec['type']; this.render(card) }))
    card.querySelector('[data-unit]')?.addEventListener('change', (e) => { this.spec.dateUnit = (e.target as HTMLSelectElement).value as SeriesSpec['dateUnit'] })
    card.querySelector('[data-step]')?.addEventListener('change', (e) => { this.spec.step = Number((e.target as HTMLInputElement).value) || 1 })
    card.querySelector('[data-ok]')?.addEventListener('click', () => {
      const stopStr = (card.querySelector('[data-stop]') as HTMLInputElement).value.trim()
      const stepStr = (card.querySelector('[data-step]') as HTMLInputElement).value
      this.spec.step = Number(stepStr) || 1
      this.spec.stop = stopStr === '' ? undefined : Number(stopStr)
      this.o.onApply(this.spec)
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
