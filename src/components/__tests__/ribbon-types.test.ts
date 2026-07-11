import { describe, it, expect } from 'vitest'
import {
  resolveRibbon,
  mergeUserState,
  segmentGroupItems,
  sectionGroups,
  TOOL_CATALOG,
  TOOL_CATALOG_BY_ID,
  LEGACY_DEFAULT_TOOLS,
  DEFAULT_RIBBON,
  isRibbonMode,
  type ToolSection,
  type RibbonUserState,
} from '../ribbon-types'
import type { ResolvedToolbarItem } from '../toolbar-types'

const sm = (id: string): ResolvedToolbarItem => ({ id, kind: 'builtin', size: 'small' })
const lg = (id: string): ResolvedToolbarItem => ({ id, kind: 'builtin', size: 'large' })
const br = (): ResolvedToolbarItem => ({ id: 'br', type: 'rowbreak', kind: 'builtin' })

describe('resolveRibbon — 默认 Ribbon(1.16.0)+ 切回 legacy :toolbar', () => {
  it('无 ribbon 无 toolbar → 内置默认 Ribbon(7 板块,ribbonMode,显示 tab 条)', () => {
    const r = resolveRibbon({})
    expect(r.sections).not.toBeNull()
    expect(r.sections!).toHaveLength(DEFAULT_RIBBON.sections.length) // 7 板块
    expect(r.sections![0].id).toBe('home')
    expect(r.ribbonMode).toBe(true)
    expect(r.singleSection).toBe(false)
    expect(r.activeSectionId).toBe('home')
  })

  it('toolbar === true(壳默认值)→ 仍是内置默认 Ribbon', () => {
    const r = resolveRibbon({ toolbar: true })
    expect(r.ribbonMode).toBe(true)
    expect(r.sections![0].id).toBe('home')
    expect(r.singleSection).toBe(false)
  })

  it('toolbar === false → 不渲染,ribbonMode=false', () => {
    const r = resolveRibbon({ toolbar: false })
    expect(r.sections).toBeNull()
    expect(r.ribbonMode).toBe(false)
  })

  it('切回旧栏:传 toolbar 数组 → 单板块 legacy 扁平(隐藏 tab 条,ribbonMode=false)', () => {
    const r = resolveRibbon({ toolbar: LEGACY_DEFAULT_TOOLS })
    expect(r.sections!).toHaveLength(1)
    expect(r.sections![0].id).toBe('__legacy')
    expect(r.sections![0].editable).toBe(false)
    expect(r.sections![0].tools).toEqual(LEGACY_DEFAULT_TOOLS)
    expect(r.singleSection).toBe(true)
    expect(r.ribbonMode).toBe(false)
    expect(r.activeSectionId).toBe('__legacy')
  })

  it('toolbar 数组:字符串原样保留、顺序不变', () => {
    const r = resolveRibbon({ toolbar: ['find', '|', 'sort', 'export'] })
    expect(r.sections![0].tools).toEqual(['find', '|', 'sort', 'export'])
    expect(r.singleSection).toBe(true)
    expect(r.ribbonMode).toBe(false)
  })

  it('isRibbonMode:默认/true=是,数组/false=否,ribbon 对象=是', () => {
    expect(isRibbonMode(undefined, undefined)).toBe(true)
    expect(isRibbonMode(undefined, true)).toBe(true)
    expect(isRibbonMode(undefined, ['find'])).toBe(false)
    expect(isRibbonMode(undefined, false)).toBe(false)
    expect(isRibbonMode(false, undefined)).toBe(false)
    expect(isRibbonMode({ sections: [] }, undefined)).toBe(true)
  })

  it('toolbar 数组含内联自定义对象 → 合成 id + customItems', () => {
    const custom = { id: 'my-btn', label: '自定义', onClick: () => {} }
    const r = resolveRibbon({ toolbar: ['find', custom] })
    expect(r.sections![0].tools).toEqual(['find', 'my-btn'])
    expect(r.customItems['my-btn']).toBe(custom)
  })

  it('toolbar 数组内联无 id 对象 → __custom_N', () => {
    const custom = { label: '无 id', onClick: () => {} } as any
    const r = resolveRibbon({ toolbar: [custom, 'find'] })
    expect(r.sections![0].tools![0]).toBe('__custom_0')
    expect(r.customItems['__custom_0']).toBe(custom)
  })
})

describe('resolveRibbon — ribbon prop 多板块', () => {
  const cfg = {
    sections: [
      { id: 'home', name: '开始', editable: true, tools: ['copy', 'wrap-text'] },
      { id: 'insert', name: '插入', editable: true, tools: ['pivot-table'] },
    ] as ToolSection[],
    defaultSectionId: 'insert',
  }

  it('ribbon 提供 → 多板块,不隐藏 tab 条', () => {
    const r = resolveRibbon({ ribbon: cfg })
    expect(r.sections).toHaveLength(2)
    expect(r.singleSection).toBe(false)
  })

  it('defaultSectionId 决定激活板块', () => {
    const r = resolveRibbon({ ribbon: cfg })
    expect(r.activeSectionId).toBe('insert')
  })

  it('ribbon === false → 不渲染', () => {
    const r = resolveRibbon({ ribbon: false })
    expect(r.sections).toBeNull()
  })

  it('ribbon 优先于 toolbar', () => {
    const r = resolveRibbon({ ribbon: cfg, toolbar: ['find'] })
    expect(r.sections).toHaveLength(2)
  })
})

describe('mergeUserState — 持久化覆盖', () => {
  const base: ToolSection[] = [
    { id: 'home', name: '开始', editable: true, tools: ['copy'] },
    { id: 'locked', name: '内置', editable: false, tools: ['find'] },
  ]

  it('用户态为空 → 原样返回 base', () => {
    expect(mergeUserState(base, null).sections).toBe(base)
  })

  it('用户态存在 → 用用户 sections + 回激活 id', () => {
    const us: RibbonUserState = {
      v: 1,
      sections: [{ id: 'home', name: '我的开始', editable: true, tools: ['copy', 'wrap-text'] }],
      activeSectionId: 'home',
    }
    const r = mergeUserState(base, us)
    expect(r.sections[0].name).toBe('我的开始')
    expect(r.activeSectionId).toBe('home')
  })

  it('丢弃未知工具 id', () => {
    const us: RibbonUserState = {
      v: 1,
      sections: [{ id: 'home', name: '开始', editable: true, tools: ['copy', 'ghost-tool', 'wrap-text'] }],
    }
    const r = mergeUserState(base, us)
    expect(r.sections[0].tools).toEqual(['copy', 'wrap-text'])
  })

  it('回注 base 里缺失的锁定种子板块', () => {
    const us: RibbonUserState = {
      v: 1,
      sections: [{ id: 'home', name: '开始', editable: true, tools: ['copy'] }],
    }
    const r = mergeUserState(base, us)
    expect(r.sections.some((s) => s.id === 'locked')).toBe(true)
  })

  it('额外 id 集合(自定义 id)被当作已知', () => {
    const us: RibbonUserState = {
      v: 1,
      sections: [{ id: 'home', name: '开始', editable: true, tools: ['copy', 'my-btn'] }],
    }
    const r = mergeUserState(base, us, new Set(['my-btn']))
    expect(r.sections[0].tools).toEqual(['copy', 'my-btn'])
  })
})

describe('resolveRibbon — 叠加用户态', () => {
  it('ribbon + userState → 用户 sections 生效、激活 id 生效', () => {
    const cfg = { sections: [{ id: 'home', name: '开始', editable: true, tools: ['copy'] }] as ToolSection[] }
    const us: RibbonUserState = {
      v: 1,
      sections: [
        { id: 'home', name: '开始', editable: true, tools: ['copy'] },
        { id: 'mine', name: '我的', editable: true, tools: ['find'] },
      ],
      activeSectionId: 'mine',
    }
    const r = resolveRibbon({ ribbon: cfg, userState: us })
    expect(r.sections).toHaveLength(2)
    expect(r.activeSectionId).toBe('mine')
    expect(r.singleSection).toBe(false)
  })
})

describe('sectionGroups — 分组视图归一化', () => {
  it('有 groups 用 groups', () => {
    const s: ToolSection = { id: 'h', name: '开始', editable: true, groups: [{ id: 'g1', name: '字体', tools: ['bold'] }] }
    expect(sectionGroups(s)).toHaveLength(1)
    expect(sectionGroups(s)[0].name).toBe('字体')
  })
  it('无 groups → 扁平 tools 包成一个无名组', () => {
    const s: ToolSection = { id: 'l', name: '工具', editable: false, tools: ['find', 'filter'] }
    const g = sectionGroups(s)
    expect(g).toHaveLength(1)
    expect(g[0].name).toBe('')
    expect(g[0].tools).toEqual(['find', 'filter'])
  })
})

describe('segmentGroupItems — WPS 段/行切分', () => {
  it('全 small + 一个 rowbreak → 一段 smalls,两行', () => {
    const segs = segmentGroupItems([sm('a'), sm('b'), br(), sm('c')])
    expect(segs).toHaveLength(1)
    expect(segs[0].kind).toBe('smalls')
    const s = segs[0] as { kind: 'smalls'; rows: ResolvedToolbarItem[][] }
    expect(s.rows).toHaveLength(2)
    expect(s.rows[0].map((i) => i.id)).toEqual(['a', 'b'])
    expect(s.rows[1].map((i) => i.id)).toEqual(['c'])
  })
  it('large 夹在中间 → 切成 smalls / large / smalls 三段', () => {
    const segs = segmentGroupItems([sm('a'), lg('big'), sm('b')])
    expect(segs.map((s) => s.kind)).toEqual(['smalls', 'large', 'smalls'])
    expect((segs[1] as { item: ResolvedToolbarItem }).item.id).toBe('big')
  })
  it('separator 自成一段', () => {
    const segs = segmentGroupItems([sm('a'), { id: 'sep', type: 'separator', kind: 'builtin' }, sm('b')])
    expect(segs).toHaveLength(3)
  })
  it('无 rowbreak → 单行', () => {
    const segs = segmentGroupItems([sm('a'), sm('b'), sm('c')])
    const s = segs[0] as { kind: 'smalls'; rows: ResolvedToolbarItem[][] }
    expect(s.rows).toHaveLength(1)
  })
})

describe('TOOL_CATALOG 完整性', () => {
  it('id 唯一', () => {
    const ids = TOOL_CATALOG.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('每项都有 label/icon/group', () => {
    for (const t of TOOL_CATALOG) {
      expect(t.label).toBeTruthy()
      expect(t.icon).toBeTruthy()
      expect(t.group).toBeTruthy()
    }
  })
  it('BY_ID 一致', () => {
    expect(Object.keys(TOOL_CATALOG_BY_ID).length).toBe(TOOL_CATALOG.length)
    expect(TOOL_CATALOG_BY_ID['find'].label).toBe('查找')
  })
})
