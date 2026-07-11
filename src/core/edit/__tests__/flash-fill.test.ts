import { describe, it, expect } from 'vitest'
import { synthesizeFlashFill, applyFlashProgram, inferFlashFill } from '../flash-fill'

describe('Flash Fill 启发式引擎', () => {
  it('拼接带分隔符:["张","三"] → "张 三",套到其余行', () => {
    const rows = [['张', '三'], ['李', '四'], ['王', '五']]
    const r = inferFlashFill(rows, [{ row: 0, output: '张 三' }])!
    expect(r).not.toBeNull()
    expect(r.outputs).toEqual([
      { row: 1, value: '李 四' },
      { row: 2, value: '王 五' },
    ])
  })

  it('分词取首段:全名 "john smith" → "john"', () => {
    const rows = [['john smith'], ['mary jane'], ['al bert']]
    const r = inferFlashFill(rows, [{ row: 0, output: 'john' }])!
    expect(r.outputs.map((o) => o.value)).toEqual(['mary', 'al'])
  })

  it('分词取末段(fromEnd):"a-b-c" → "c",跨不同段数仍取最后一段', () => {
    const rows = [['a-b-c'], ['x-y'], ['p-q-r-s']]
    const r = inferFlashFill(rows, [{ row: 0, output: 'c' }])!
    expect(r.outputs.map((o) => o.value)).toEqual(['y', 's'])
  })

  it('域名提取:"u@example.com" → "example.com"(按 @ 分词)', () => {
    const rows = [['u@example.com'], ['bob@foo.org'], ['zoe@bar.net']]
    const r = inferFlashFill(rows, [{ row: 0, output: 'example.com' }])!
    expect(r.outputs.map((o) => o.value)).toEqual(['foo.org', 'bar.net'])
  })

  it('多源列拼接:姓 + 名 → "名·姓"', () => {
    const rows = [['A', 'B'], ['C', 'D']]
    const r = inferFlashFill(rows, [{ row: 0, output: 'B·A' }])!
    expect(r.outputs).toEqual([{ row: 1, value: 'D·C' }])
  })

  it('多样例择一致程序:两个样例都用「取末段」', () => {
    const rows = [['a b c'], ['d e'], ['f g h i'], ['j k']]
    const r = inferFlashFill(rows, [{ row: 0, output: 'c' }, { row: 1, output: 'e' }])!
    // row2 末段 i、row3 末段 k
    expect(r.outputs.map((o) => o.value)).toEqual(['i', 'k'])
  })

  it('定长子串兜底:"2026-07" → "26"(前 4 位起截 2)', () => {
    const prog = synthesizeFlashFill(['2026-07'], '26')!
    expect(applyFlashProgram(prog, ['2031-12'])).toBe('31')
  })

  it('整行源皆空的行跳过;已有样例行不覆盖', () => {
    const rows = [['a', 'b'], ['', ''], ['c', 'd']]
    const r = inferFlashFill(rows, [{ row: 0, output: 'a-b' }])!
    expect(r.outputs).toEqual([{ row: 2, value: 'c-d' }])
  })

  it('无样例 → null', () => {
    expect(inferFlashFill([['a', 'b']], [])).toBeNull()
  })

  it('applyFlashProgram token 越界 → null(不炸)', () => {
    const prog = synthesizeFlashFill(['a b c'], 'c')! // token fromEnd
    expect(applyFlashProgram(prog, [''])).toBeNull()
  })
})
