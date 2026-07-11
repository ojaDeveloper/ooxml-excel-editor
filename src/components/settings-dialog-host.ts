/**
 * 统一设置面板(框架无关 plain DOM,三壳共用 —— 同 number-format-dialog-host 模式,但放在
 * components/ 中性层:它配置的是"工具板块"(壳/UI 概念)+ 少量运行时视图设置,不属于 core 引擎)。
 *
 * 左侧 tab:
 *   1. 工具板块  —— 新建/改名/删除板块、↑↓ 重排板块、给板块勾选分配工具、↑↓ 重排板块内工具。改动即回调
 *                    onRibbonChange(→ 壳持久化 localStorage + 重渲 Ribbon)。
 *   2. 视图      —— 运行时设置(缩放)。更多设置(之前只能靠 props 的)可继续往这加。
 *   底部「重置板块布局」→ onReset(清 localStorage 回默认)。
 *
 * 1.16.0 新增。
 */
import type { ToolSection, ToolMeta } from './ribbon-types'
import { isSeparatorId } from './ribbon-types'
import { type PasteBehavior, DEFAULT_PASTE_BEHAVIOR, PASTE_PRESET_VALUES_ONLY, resolvePasteBehavior } from '@/core/edit/paste-behavior'
import { PASTE_BEHAVIOR_FIELDS } from '@/core/viewer/paste-config-host'
import { KEYBOARD_SHORTCUTS, type ShortcutGroup } from '@/core/viewer/shortcuts'

export interface SettingsDialogOptions {
  sections: ToolSection[]
  activeSectionId: string
  /** 可分配工具的元数据清单(TOOL_CATALOG)。 */
  catalog: ToolMeta[]
  /** 当前缩放(0.1~4)。 */
  zoom: number
  /** 当前是否编辑模式(常规 tab 的开关回显)。 */
  editable: boolean
  /** 当前 WPS 单元格内嵌图(DISPIMG)贴合方式(常规 tab 回显)。 */
  cellImageFit: 'fill' | 'contain' | 'cover'
  /** 当前粘贴行为(粘贴 tab 回显)。 */
  pasteBehavior: PasteBehavior
  /** 板块结构变化(新建/改名/删/排/分配)→ 壳持久化 + 应用。 */
  onRibbonChange: (sections: ToolSection[], activeSectionId: string) => void
  /** 运行时设置变化(编辑模式 / 缩放 / 内嵌图贴合 / 粘贴行为)。 */
  onRuntimeChange: (patch: { zoom?: number; editable?: boolean; cellImageFit?: 'fill' | 'contain' | 'cover'; pasteBehavior?: PasteBehavior }) => void
  /** 重置板块布局(清持久化)。 */
  onReset: () => void
}

const BTN = 'height:28px;padding:0 12px;border-radius:5px;cursor:pointer;font:inherit'
const PRIMARY = `${BTN};border:1px solid #1b7f4d;background:#21a366;color:#fff`
const PLAIN = `${BTN};border:1px solid #d0d5dd;background:#fff;color:#1f2329`
const MINI = 'width:24px;height:24px;border:1px solid #d0d5dd;background:#fff;border-radius:4px;cursor:pointer;font:inherit;color:#475467;line-height:1'

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
}

type Tab = 'ribbon' | 'view' | 'paste' | 'shortcuts'

export class SettingsDialogHost {
  private el: HTMLElement | null = null
  private cleanup: (() => void) | null = null
  private tab: Tab = 'ribbon'
  private sections: ToolSection[] = []
  private activeId = ''
  private selSectionId = '' // 板块管理里当前选中的板块
  private catalog: ToolMeta[] = []
  private zoom = 1
  private editable = false
  private cellImageFit: 'fill' | 'contain' | 'cover' = 'fill'
  private pasteBehavior: PasteBehavior = DEFAULT_PASTE_BEHAVIOR
  private o!: SettingsDialogOptions

  show(opts: SettingsDialogOptions): void {
    if (typeof document === 'undefined') return
    this.close()
    this.o = opts
    // 深拷贝一份工作副本(编辑不直接改外部)
    this.sections = opts.sections.map((s) => ({
      ...s,
      ...(s.tools ? { tools: [...s.tools] } : {}),
      ...(s.groups ? { groups: s.groups.map((g) => ({ ...g, tools: [...g.tools] })) } : {}),
    }))
    this.activeId = opts.activeSectionId
    this.selSectionId = opts.activeSectionId || (this.sections[0]?.id ?? '')
    this.catalog = opts.catalog
    this.zoom = opts.zoom
    this.editable = opts.editable
    this.cellImageFit = opts.cellImageFit
    this.pasteBehavior = resolvePasteBehavior(opts.pasteBehavior)
    this.tab = 'ribbon'

    const mask = document.createElement('div')
    mask.className = 'ooxml-settings-mask'
    mask.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;'
    const card = document.createElement('div')
    card.className = 'ooxml-settings-card'
    card.style.cssText = "width:720px;max-width:96vw;height:520px;max-height:92vh;display:flex;flex-direction:column;background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px/1.5 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:#1f2329;overflow:hidden"
    mask.appendChild(card)
    document.body.appendChild(mask)
    this.el = mask
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.close() }
    mask.addEventListener('mousedown', (e) => { if (e.target === mask) this.close() })
    document.addEventListener('keydown', onKey, true)
    this.cleanup = () => document.removeEventListener('keydown', onKey, true)
    this.render(card)
  }

  /** 应用板块工作副本到外部(持久化 + 重渲)。 */
  private emitRibbon(): void {
    // activeId 若被删则回退首个
    if (!this.sections.some((s) => s.id === this.activeId)) this.activeId = this.sections[0]?.id ?? ''
    this.o.onRibbonChange(this.sections.map((s) => ({
      ...s,
      ...(s.tools ? { tools: [...s.tools] } : {}),
      ...(s.groups ? { groups: s.groups.map((g) => ({ ...g, tools: [...g.tools] })) } : {}),
    })), this.activeId)
  }

  private newSectionId(): string {
    let n = 1
    while (this.sections.some((s) => s.id === 'sec-' + n)) n++
    return 'sec-' + n
  }

  private render(card: HTMLElement): void {
    card.innerHTML = [
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:13px 16px;border-bottom:1px solid #eef0f2;font-weight:600">',
      '<span>设置</span><button data-close style="border:0;background:none;font-size:20px;line-height:1;color:#8a8f98;cursor:pointer">×</button></div>',
      '<div style="flex:1;display:flex;min-height:0">',
      // 左 tab rail
      '<div style="flex:0 0 130px;border-right:1px solid #eef0f2;padding:10px 8px;display:flex;flex-direction:column;gap:4px">',
      this.tabBtn('ribbon', '工具板块'),
      this.tabBtn('view', '常规'),
      this.tabBtn('paste', '粘贴'),
      this.tabBtn('shortcuts', '快捷键'),
      '</div>',
      // 右 body
      `<div data-body style="flex:1;overflow:auto;padding:14px 16px"></div>`,
      '</div>',
      '<div style="display:flex;justify-content:space-between;gap:8px;padding:12px 16px;border-top:1px solid #eef0f2;background:#fafbfc">',
      `<button data-reset style="${PLAIN}">重置板块布局</button>`,
      `<button data-done style="${PRIMARY}">完成</button>`,
      '</div>',
    ].join('')
    const body = card.querySelector('[data-body]') as HTMLElement
    if (this.tab === 'ribbon') this.renderRibbonTab(body)
    else if (this.tab === 'paste') this.renderPasteTab(body)
    else if (this.tab === 'shortcuts') this.renderShortcutsTab(body)
    else this.renderViewTab(body)

    card.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      this.tab = (b as HTMLElement).dataset.tab as Tab
      this.render(card)
    }))
    card.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-done]')?.addEventListener('click', () => this.close())
    card.querySelector('[data-reset]')?.addEventListener('click', () => { this.o.onReset(); this.close() })
  }

  private tabBtn(id: Tab, label: string): string {
    const on = this.tab === id
    return `<button data-tab="${id}" style="text-align:left;padding:7px 10px;border:0;border-radius:6px;cursor:pointer;font:inherit;background:${on ? '#e8f0fe' : 'transparent'};color:${on ? '#1a73e8' : '#1f2329'};font-weight:${on ? 600 : 400}">${label}</button>`
  }

  // ---- 工具板块 tab ----
  private renderRibbonTab(host: HTMLElement): void {
    const sel = this.sections.find((s) => s.id === this.selSectionId) ?? this.sections[0]
    host.innerHTML = [
      '<div style="display:flex;gap:14px;height:100%">',
      // 板块列表
      '<div style="flex:0 0 200px;display:flex;flex-direction:column">',
      '<div style="font-weight:600;margin-bottom:6px">板块</div>',
      `<div data-seclist style="flex:1;overflow:auto;border:1px solid #eef0f2;border-radius:6px"></div>`,
      `<button data-newsec style="${PLAIN};margin-top:8px">＋ 新建板块</button>`,
      '</div>',
      // 选中板块的工具分配
      '<div style="flex:1;display:flex;flex-direction:column;min-width:0">',
      `<div style="font-weight:600;margin-bottom:6px">${sel ? esc(sel.name) : '(无板块)'} · 工具</div>`,
      `<div data-assign style="flex:1;overflow:auto;border:1px solid #eef0f2;border-radius:6px;padding:8px"></div>`,
      '</div>',
      '</div>',
    ].join('')
    this.renderSecList(host.querySelector('[data-seclist]') as HTMLElement)
    if (sel) this.renderAssign(host.querySelector('[data-assign]') as HTMLElement, sel)
    host.querySelector('[data-newsec]')?.addEventListener('click', () => {
      const id = this.newSectionId()
      this.sections.push({ id, name: '新板块', editable: true, tools: [] })
      this.selSectionId = id
      this.emitRibbon()
      this.renderRibbonTab(host)
    })
  }

  private renderSecList(host: HTMLElement): void {
    host.innerHTML = this.sections.map((s, i) => {
      const on = s.id === this.selSectionId
      const nameCell = s.editable
        ? `<input data-rename="${s.id}" value="${esc(s.name)}" style="border:0;background:transparent;font:inherit;color:inherit;width:100%;padding:0" />`
        : `<span title="内置板块(不可改名/删除)">${esc(s.name)} 🔒</span>`
      return [
        `<div data-secrow="${s.id}" style="display:flex;align-items:center;gap:4px;padding:6px 8px;cursor:pointer;background:${on ? '#e8f0fe' : 'transparent'};border-bottom:1px solid #f2f3f5">`,
        `<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${nameCell}</span>`,
        `<button data-up="${i}" title="上移" style="${MINI}"${i === 0 ? ' disabled' : ''}>↑</button>`,
        `<button data-down="${i}" title="下移" style="${MINI}"${i === this.sections.length - 1 ? ' disabled' : ''}>↓</button>`,
        s.editable ? `<button data-del="${s.id}" title="删除板块" style="${MINI};color:#d92d20">✕</button>` : '',
        '</div>',
      ].join('')
    }).join('') || '<div style="padding:10px;color:#98a2b3">暂无板块</div>'

    host.querySelectorAll('[data-secrow]').forEach((r) => r.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button,input')) return
      this.selSectionId = (r as HTMLElement).dataset.secrow!
      this.renderRibbonTab(host.closest('[data-body]') as HTMLElement)
    }))
    host.querySelectorAll('[data-rename]').forEach((inp) => inp.addEventListener('change', () => {
      const el = inp as HTMLInputElement
      const s = this.sections.find((x) => x.id === el.dataset.rename)
      if (s) { s.name = el.value.trim() || s.name; this.emitRibbon() }
    }))
    host.querySelectorAll('[data-up],[data-down]').forEach((b) => b.addEventListener('click', () => {
      const el = b as HTMLElement
      const i = Number(el.dataset.up ?? el.dataset.down)
      const j = el.dataset.up != null ? i - 1 : i + 1
      if (j < 0 || j >= this.sections.length) return
      ;[this.sections[i], this.sections[j]] = [this.sections[j], this.sections[i]]
      this.emitRibbon()
      this.renderRibbonTab(host.closest('[data-body]') as HTMLElement)
    }))
    host.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.del!
      this.sections = this.sections.filter((s) => s.id !== id)
      if (this.selSectionId === id) this.selSectionId = this.sections[0]?.id ?? ''
      this.emitRibbon()
      this.renderRibbonTab(host.closest('[data-body]') as HTMLElement)
    }))
  }

  private renderAssign(host: HTMLElement, sec: ToolSection): void {
    if (sec.groups && sec.groups.length) { this.renderAssignGrouped(host, sec); return }
    if (!sec.tools) sec.tools = []
    const tools = sec.tools
    // 已分配(可 ↑↓ 重排 / 移除)
    const assigned = tools.map((tid, i) => {
      const meta = this.catalog.find((m) => m.id === tid)
      const label = isSeparatorId(tid) ? '— 分隔线 —' : (meta?.label ?? tid)
      return [
        `<div style="display:flex;align-items:center;gap:4px;padding:4px 6px;background:#f7f8fa;border:1px solid #eef0f2;border-radius:5px;margin-bottom:4px">`,
        `<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(label)}</span>`,
        `<button data-tup="${i}" title="上移" style="${MINI}"${i === 0 ? ' disabled' : ''}>↑</button>`,
        `<button data-tdown="${i}" title="下移" style="${MINI}"${i === tools.length - 1 ? ' disabled' : ''}>↓</button>`,
        `<button data-trem="${i}" title="移除" style="${MINI};color:#d92d20">✕</button>`,
        '</div>',
      ].join('')
    }).join('') || '<div style="color:#98a2b3;padding:6px">未分配工具;从下方勾选加入。</div>'

    // 可选工具(按 group 分组,勾选加入 / 取消移除)
    const groups = new Map<string, ToolMeta[]>()
    for (const m of this.catalog) { if (!groups.has(m.group)) groups.set(m.group, []); groups.get(m.group)!.push(m) }
    const inSec = new Set(tools)
    const picker = [...groups.entries()].map(([g, metas]) => [
      `<div style="margin:8px 0 4px;color:#475467;font-weight:600">${esc(g)}</div>`,
      '<div style="display:flex;flex-wrap:wrap;gap:6px">',
      ...metas.map((m) => `<label style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border:1px solid ${inSec.has(m.id) ? '#21a366' : '#e5e7eb'};border-radius:14px;cursor:pointer;background:${inSec.has(m.id) ? '#eafaf1' : '#fff'}"><input type="checkbox" data-pick="${m.id}"${inSec.has(m.id) ? ' checked' : ''} style="margin:0"> ${esc(m.label)}</label>`),
      '</div>',
    ].join('')).join('')

    host.innerHTML = [
      '<div style="font-weight:600;margin-bottom:4px">已分配</div>',
      assigned,
      `<div style="margin-top:6px"><button data-addsep style="${PLAIN};height:24px;padding:0 10px">＋ 加分隔线</button></div>`,
      '<div style="font-weight:600;margin:12px 0 2px">可选工具</div>',
      picker,
    ].join('')

    const rerender = () => this.renderRibbonTab(host.closest('[data-body]') as HTMLElement)
    host.querySelectorAll('[data-tup],[data-tdown]').forEach((b) => b.addEventListener('click', () => {
      const el = b as HTMLElement
      const i = Number(el.dataset.tup ?? el.dataset.tdown)
      const j = el.dataset.tup != null ? i - 1 : i + 1
      if (j < 0 || j >= tools.length) return
      ;[tools[i], tools[j]] = [tools[j], tools[i]]
      this.emitRibbon(); rerender()
    }))
    host.querySelectorAll('[data-trem]').forEach((b) => b.addEventListener('click', () => {
      tools.splice(Number((b as HTMLElement).dataset.trem), 1)
      this.emitRibbon(); rerender()
    }))
    host.querySelector('[data-addsep]')?.addEventListener('click', () => {
      tools.push('separator'); this.emitRibbon(); rerender()
    })
    host.querySelectorAll('[data-pick]').forEach((c) => c.addEventListener('change', () => {
      const el = c as HTMLInputElement
      const id = el.dataset.pick!
      if (el.checked) { if (!tools.includes(id)) tools.push(id) }
      else sec.tools = tools.filter((t) => t !== id)
      this.emitRibbon(); rerender()
    }))
  }

  /** 分组板块(WPS 式)的工具分配:按命名组管理 —— 新建/改名/删组、组内勾选分配 + ↑↓ 重排。 */
  private renderAssignGrouped(host: HTMLElement, sec: ToolSection): void {
    const groups = sec.groups!
    const rerender = () => this.renderRibbonTab(host.closest('[data-body]') as HTMLElement)
    const catByGroup = new Map<string, ToolMeta[]>()
    for (const m of this.catalog) { if (!catByGroup.has(m.group)) catByGroup.set(m.group, []); catByGroup.get(m.group)!.push(m) }

    host.innerHTML = groups.map((g, gi) => {
      const inG = new Set(g.tools)
      const chips = g.tools.map((tid, i) => {
        const label = isSeparatorId(tid) ? '｜' : (this.catalog.find((m) => m.id === tid)?.label ?? tid)
        return `<span style="display:inline-flex;align-items:center;gap:2px;padding:2px 6px;background:#f2f4f7;border-radius:12px;margin:0 4px 4px 0"><button data-gtup="${gi}:${i}" style="${MINI};width:18px;height:18px"${i === 0 ? ' disabled' : ''}>↑</button>${esc(label)}<button data-gtrem="${gi}:${i}" style="${MINI};width:18px;height:18px;color:#d92d20">✕</button></span>`
      }).join('') || '<span style="color:#98a2b3">（空组）</span>'
      // 该组的候选工具(用组名匹配 catalog group,匹配不到就列全部未在本组的)
      const cand = (catByGroup.get(g.name) ?? this.catalog).filter((m) => !inG.has(m.id))
      const picker = cand.map((m) => `<label style="display:inline-flex;align-items:center;gap:3px;padding:2px 7px;border:1px solid #e5e7eb;border-radius:12px;cursor:pointer;margin:0 4px 4px 0"><input type="checkbox" data-gpick="${gi}:${m.id}" style="margin:0"> ${esc(m.label)}</label>`).join('')
      return [
        `<div style="border:1px solid #eef0f2;border-radius:7px;padding:8px 10px;margin-bottom:8px">`,
        `<div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">`,
        `<input data-grename="${gi}" value="${esc(g.name)}" style="font-weight:600;border:0;border-bottom:1px dashed #d0d5dd;background:transparent;font:inherit;color:inherit;flex:1" />`,
        `<button data-gup="${gi}" style="${MINI}"${gi === 0 ? ' disabled' : ''}>↑</button>`,
        `<button data-gdown="${gi}" style="${MINI}"${gi === groups.length - 1 ? ' disabled' : ''}>↓</button>`,
        `<button data-gdel="${gi}" style="${MINI};color:#d92d20">✕</button>`,
        `</div>`,
        `<div style="margin-bottom:6px">${chips}<button data-gsep="${gi}" style="${MINI};width:auto;padding:0 6px">＋分隔</button></div>`,
        `<div style="font-size:12px;color:#98a2b3;margin-bottom:2px">添加工具:</div><div>${picker}</div>`,
        `</div>`,
      ].join('')
    }).join('') + `<button data-gnew style="${PLAIN}">＋ 新建组</button>`

    const gid = (s: string) => { const [a, b] = s.split(':'); return [Number(a), b] as const }
    host.querySelectorAll('[data-grename]').forEach((inp) => inp.addEventListener('change', () => {
      const el = inp as HTMLInputElement; const g = groups[Number(el.dataset.grename)]
      if (g) { g.name = el.value.trim() || g.name; this.emitRibbon() }
    }))
    host.querySelectorAll('[data-gup],[data-gdown]').forEach((b) => b.addEventListener('click', () => {
      const el = b as HTMLElement; const i = Number(el.dataset.gup ?? el.dataset.gdown); const j = el.dataset.gup != null ? i - 1 : i + 1
      if (j < 0 || j >= groups.length) return
      ;[groups[i], groups[j]] = [groups[j], groups[i]]; this.emitRibbon(); rerender()
    }))
    host.querySelectorAll('[data-gdel]').forEach((b) => b.addEventListener('click', () => {
      groups.splice(Number((b as HTMLElement).dataset.gdel), 1); this.emitRibbon(); rerender()
    }))
    host.querySelectorAll('[data-gtup]').forEach((b) => b.addEventListener('click', () => {
      const [gi, ii] = gid((b as HTMLElement).dataset.gtup!); const i = Number(ii); const t = groups[gi].tools
      if (i <= 0) return; [t[i], t[i - 1]] = [t[i - 1], t[i]]; this.emitRibbon(); rerender()
    }))
    host.querySelectorAll('[data-gtrem]').forEach((b) => b.addEventListener('click', () => {
      const [gi, ii] = gid((b as HTMLElement).dataset.gtrem!); groups[gi].tools.splice(Number(ii), 1); this.emitRibbon(); rerender()
    }))
    host.querySelectorAll('[data-gsep]').forEach((b) => b.addEventListener('click', () => {
      groups[Number((b as HTMLElement).dataset.gsep)].tools.push('separator'); this.emitRibbon(); rerender()
    }))
    host.querySelectorAll('[data-gpick]').forEach((c) => c.addEventListener('change', () => {
      const [gi, id] = gid((c as HTMLElement).dataset.gpick!); if (!groups[gi].tools.includes(id)) groups[gi].tools.push(id)
      this.emitRibbon(); rerender()
    }))
    host.querySelector('[data-gnew]')?.addEventListener('click', () => {
      let n = 1; while (groups.some((g) => g.id === 'g' + n)) n++
      groups.push({ id: 'g' + n, name: '新组', tools: [] }); this.emitRibbon(); rerender()
    })
  }

  // ---- 常规 tab(运行时设置:编辑模式 / 缩放)----
  private renderViewTab(host: HTMLElement): void {
    const opts = [0.5, 0.75, 1, 1.25, 1.5, 2].map((z) => `<option value="${z}"${Math.abs(z - this.zoom) < 0.001 ? ' selected' : ''}>${Math.round(z * 100)}%</option>`).join('')
    host.innerHTML = [
      // 编辑模式
      '<label style="display:flex;align-items:center;gap:8px;margin-bottom:16px;cursor:pointer">',
      `<input type="checkbox" data-editable${this.editable ? ' checked' : ''} style="width:16px;height:16px;margin:0">`,
      '<span style="font-weight:500">编辑模式</span>',
      '<span style="color:#98a2b3">开启后可改值 / 样式 / 列宽行高 / 增删行列(默认只读)</span>',
      '</label>',
      // 缩放
      '<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">',
      '<span style="flex:0 0 80px;color:#475467">缩放</span>',
      `<select data-zoom style="${PLAIN};height:30px">${opts}</select>`,
      '</div>',
      // WPS 内嵌图贴合方式
      '<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">',
      '<span style="flex:0 0 80px;color:#475467">内嵌图贴合</span>',
      `<select data-cellimgfit style="${PLAIN};height:30px">`,
      ...(['fill', 'contain', 'cover'] as const).map((f) => `<option value="${f}"${this.cellImageFit === f ? ' selected' : ''}>${{ fill: '拉伸铺满(fill,同 WPS)', contain: '等比留白(contain)', cover: '等比裁剪(cover)' }[f]}</option>`),
      '</select>',
      '</div>',
      '<div style="color:#98a2b3">数据透视表 / 条件格式 由组件 props 开启(<code>pivotTable</code> / <code>conditionalFormat</code>)。</div>',
    ].join('')
    host.querySelector('[data-editable]')?.addEventListener('change', (e) => {
      const on = (e.target as HTMLInputElement).checked
      this.editable = on
      this.o.onRuntimeChange({ editable: on })
    })
    host.querySelector('[data-zoom]')?.addEventListener('change', (e) => {
      const z = parseFloat((e.target as HTMLSelectElement).value)
      this.zoom = z
      this.o.onRuntimeChange({ zoom: z })
    })
    host.querySelector('[data-cellimgfit]')?.addEventListener('change', (e) => {
      const f = (e.target as HTMLSelectElement).value as 'fill' | 'contain' | 'cover'
      this.cellImageFit = f
      this.o.onRuntimeChange({ cellImageFit: f })
    })
  }

  // ---- 粘贴 tab(粘贴行为配置,原独立「⚙ 粘贴配置」并入此处;字段与 paste-config-host 同源)----
  private renderPasteTab(host: HTMLElement): void {
    const cur = resolvePasteBehavior(this.pasteBehavior)
    const fieldRow = (f: (typeof PASTE_BEHAVIOR_FIELDS)[number]) => {
      const cur1 = String(cur[f.key])
      const options = f.opts.map(([v, t]) => `<option value="${v}"${v === cur1 ? ' selected' : ''}>${esc(t)}</option>`).join('')
      return [
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px dashed #eef0f2">',
        `<div style="min-width:0"><div style="font-weight:500">${esc(f.label)}</div><div style="color:#98a2b3;font-size:12px">${esc(f.hint)}</div></div>`,
        `<select data-pkey="${f.key}" style="flex:0 0 132px;height:30px;border:1px solid #d0d5dd;border-radius:5px;padding:0 6px;background:#fff;cursor:pointer">${options}</select>`,
        '</div>',
      ].join('')
    }
    host.innerHTML = [
      '<div style="color:#475467;margin-bottom:8px">控制 Ctrl+V / 右键粘贴时,源内容各方面如何落到目标(覆盖 / 合并 / 仅值)。改动即生效。</div>',
      '<div style="display:flex;gap:8px;margin-bottom:8px">',
      `<button data-preset-overwrite style="${PLAIN};flex:1">覆盖式 1:1(默认)</button>`,
      `<button data-preset-values style="${PLAIN};flex:1">仅值(保留目标)</button>`,
      '</div>',
      PASTE_BEHAVIOR_FIELDS.map(fieldRow).join(''),
    ].join('')

    const selects = () => Array.from(host.querySelectorAll('select[data-pkey]')) as HTMLSelectElement[]
    const collect = (): PasteBehavior => {
      const out = {} as Record<string, string>
      for (const s of selects()) out[s.dataset.pkey as string] = s.value
      return resolvePasteBehavior(out as Partial<PasteBehavior>)
    }
    const applyAndRerender = (cfg: PasteBehavior) => {
      this.pasteBehavior = cfg
      this.o.onRuntimeChange({ pasteBehavior: cfg })
      this.renderPasteTab(host)
    }
    for (const s of selects()) s.addEventListener('change', () => applyAndRerender(collect()))
    host.querySelector('[data-preset-overwrite]')?.addEventListener('click', () => applyAndRerender(DEFAULT_PASTE_BEHAVIOR))
    host.querySelector('[data-preset-values]')?.addEventListener('click', () => applyAndRerender(PASTE_PRESET_VALUES_ONLY))
  }

  // ---- 快捷键 tab(只读清单;单一真相源 = core KEYBOARD_SHORTCUTS)----
  private renderShortcutsTab(host: HTMLElement): void {
    const kbd = (keys: string) => keys.split(' / ').map((combo) =>
      combo.trim().split(/\s*\+\s*/).map((k) => `<kbd style="display:inline-block;min-width:16px;text-align:center;padding:1px 6px;margin:0 1px;border:1px solid #d0d5dd;border-bottom-width:2px;border-radius:4px;background:#f9fafb;font:11px/1.6 ui-monospace,Consolas,monospace;color:#344054">${esc(k)}</kbd>`).join('<span style="color:#98a2b3">+</span>')
    ).join('<span style="color:#98a2b3;margin:0 4px">/</span>')
    const row = (it: ShortcutGroup['items'][number]) => [
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px dashed #eef0f2">',
      `<span style="flex:0 0 auto">${kbd(it.keys)}</span>`,
      `<span style="flex:1;text-align:right;color:#475467">${esc(it.desc)}${it.requiresEdit ? ' <span style="color:#98a2b3;font-size:11px">(编辑模式)</span>' : ''}</span>`,
      '</div>',
    ].join('')
    host.innerHTML = [
      '<div style="color:#475467;margin-bottom:10px">当前支持的键盘快捷键(标「编辑模式」的项需开启 <b>editable</b> 后可用)。</div>',
      KEYBOARD_SHORTCUTS.map((g) => [
        `<div style="font-weight:600;margin:12px 0 2px;color:#344054">${esc(g.title)}</div>`,
        g.items.map(row).join(''),
      ].join('')).join(''),
    ].join('')
  }

  close(): void {
    this.cleanup?.()
    this.cleanup = null
    this.el?.remove()
    this.el = null
  }
  dispose(): void { this.close() }
}
