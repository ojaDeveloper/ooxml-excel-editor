import { describe, it, expect } from 'vitest'
import { FUNCTION_CATEGORIES, ALL_CATEGORIZED_FNS, parseSignature, functionMeta } from '../catalog'
import { FUNCTIONS, FUNCTION_NAMES } from '../functions'

describe('函数分类目录(公式选项卡)', () => {
  it('无孤儿函数:除「常用」外各分类的并集覆盖全部 FUNCTIONS', () => {
    const all = new Set(Object.keys(FUNCTIONS))
    const covered = new Set(ALL_CATEGORIZED_FNS)
    const missing = [...all].filter((f) => !covered.has(f))
    expect(missing, `未归类函数: ${missing.join(', ')}`).toEqual([])
  })

  it('分类里的函数名都真实存在于 FUNCTIONS(无笔误)', () => {
    for (const cat of FUNCTION_CATEGORIES) {
      for (const fn of cat.fns) {
        expect(FUNCTIONS[fn], `分类 ${cat.name} 的 ${fn} 不存在`).toBeDefined()
      }
    }
  })

  it('常用是精选子集(都在 FUNCTIONS 里)', () => {
    const common = FUNCTION_CATEGORIES.find((c) => c.key === 'common')!
    expect(common.fns.length).toBeGreaterThanOrEqual(8)
    for (const fn of common.fns) expect(FUNCTION_NAMES).toContain(fn)
  })

  it('parseSignature:可选参 [..] / 可变参 … / 无参 / 无签名回退', () => {
    // 组合:必填 + 必填 + 可变
    expect(parseSignature('SUM')).toEqual({ args: [{ label: '数值1', optional: false }, { label: '数值2', optional: false }], variadic: true })
    // 含可选参
    const vlookup = parseSignature('VLOOKUP')
    expect(vlookup.args.map((a) => a.optional)).toEqual([false, false, false, true]) // [精确] 可选
    expect(vlookup.variadic).toBe(false)
    // 无参
    expect(parseSignature('TODAY')).toEqual({ args: [], variadic: false })
    // 无签名 → 通用兜底
    const fallback = parseSignature('__NOPE__')
    expect(fallback.args.length).toBe(1)
    expect(fallback.variadic).toBe(true)
  })

  it('functionMeta 返回名/签名/参数', () => {
    const m = functionMeta('IF')
    expect(m.name).toBe('IF')
    expect(m.signature).toContain('IF(')
    expect(m.args.map((a) => a.label)).toEqual(['条件', '真值', '假值'])
  })
})
