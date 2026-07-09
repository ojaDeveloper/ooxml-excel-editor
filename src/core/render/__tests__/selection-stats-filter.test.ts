/**
 * 筛选后状态栏统计只算可见行(对齐 Excel + copySelection 的"只复制可见单元格")。
 * selectionStats 在 filteredCols 非空(= 筛选激活)时跳过 sheet.rows[row].hidden 的行。
 */
import { describe, it, expect } from 'vitest'
import { cellKey } from '../../model/types'
import { jsonToWorkbook } from '../../loader-json'

/** mock canvas 2d context 给 CanvasRenderer 构造用 */
function makeMockCanvas(): HTMLCanvasElement {
  const fakeCtx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textBaseline: 'middle', textAlign: 'left',
    canvas: { width: 800, height: 600 }, measureText: () => ({ width: 50 }),
    fillRect: () => {}, strokeRect: () => {}, fillText: () => {}, strokeText: () => {}, save: () => {}, restore: () => {},
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, rect: () => {}, arc: () => {}, fill: () => {}, stroke: () => {},
    clip: () => {}, closePath: () => {}, translate: () => {}, rotate: () => {}, scale: () => {}, setTransform: () => {},
    drawImage: () => {}, setLineDash: () => {},
  }
  return { getContext: () => fakeCtx, width: 800, height: 600, style: {} } as unknown as HTMLCanvasElement
}

describe('selectionStats 筛选时只统计可见行', () => {
  it('隐藏行在筛选态下不计入 sum/count;清筛选后恢复全量', async () => {
    const { CanvasRenderer } = await import('../canvas-renderer')
    // 单列 4 个数字:10 / 20 / 30 / 40
    const wb = jsonToWorkbook([[10], [20], [30], [40]])
    const sheet = wb.sheets[0]
    for (let row = 0; row < 4; row++) sheet.cells.set(cellKey(row, 0), { row, col: 0, type: 'number', raw: (row + 1) * 10, styleId: 0 })
    // 第 1、2 行被筛掉(隐藏)
    sheet.rows.set(1, { height: 20, hidden: true })
    sheet.rows.set(2, { height: 20, hidden: true })

    const renderer = new CanvasRenderer(makeMockCanvas(), sheet, wb, 1)
    const range = { top: 0, left: 0, bottom: 3, right: 0 }

    // 未筛选(filteredCols 空)→ 全量:10+20+30+40 = 100,count 4
    let st = renderer.selectionStats(range)
    expect(st.sum).toBe(100)
    expect(st.numCount).toBe(4)

    // 筛选激活 → 只算可见行 r0(10) + r3(40) = 50,count 2
    renderer.setFilteredCols(new Set([0]))
    st = renderer.selectionStats(range)
    expect(st.sum).toBe(50)
    expect(st.numCount).toBe(2)
    expect(st.max).toBe(40)
    expect(st.min).toBe(10)

    // 清筛选 → 恢复全量
    renderer.setFilteredCols(new Set())
    expect(renderer.selectionStats(range).sum).toBe(100)
  })
})
