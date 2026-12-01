import { describe, it, expect, vi } from 'vitest'
import { drawEdge, heavierEdge } from '../borders'
import type { BorderEdge } from '../../model/types'

const e = (style: BorderEdge['style'], color = '#000000'): BorderEdge => ({ style, color })

/** 相邻单元格共享边:取较重的线型(对齐 Excel/WPS 的边框优先级)。 */
describe('heavierEdge(共享边取较重)', () => {
  it('一侧有、一侧无 → 取有的', () => {
    expect(heavierEdge(e('thin'), undefined)).toEqual(e('thin'))
    expect(heavierEdge(undefined, e('thin'))).toEqual(e('thin'))
    expect(heavierEdge(undefined, undefined)).toBeUndefined()
  })

  it('thick 压 thin、double 压 thick、medium 压 dashed', () => {
    expect(heavierEdge(e('thin'), e('thick'))).toEqual(e('thick'))
    expect(heavierEdge(e('thick'), e('double'))).toEqual(e('double'))
    expect(heavierEdge(e('dashed'), e('medium'))).toEqual(e('medium'))
  })

  it('hair 最轻、被任何实线压过', () => {
    expect(heavierEdge(e('hair'), e('thin'))).toEqual(e('thin'))
    expect(heavierEdge(e('hair'), e('dotted'))).toEqual(e('dotted'))
  })

  it('同线型 → 取本格(a),保留其颜色', () => {
    expect(heavierEdge(e('thin', '#ff0000'), e('thin', '#00ff00'))).toEqual(e('thin', '#ff0000'))
  })

  it('none 视同无', () => {
    expect(heavierEdge(e('none'), e('thin'))).toEqual(e('thin'))
    expect(heavierEdge(e('thin'), e('none'))).toEqual(e('thin'))
  })
})

describe('drawEdge at the export boundary', () => {
  const context = () => ({
    save: vi.fn(), restore: vi.fn(), setLineDash: vi.fn(), beginPath: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(),
  })

  it('only shifts the edge when requested', () => {
    const ctx = context()
    drawEdge(ctx as unknown as CanvasRenderingContext2D, e('thin'), 0, 10, 20, 10)
    drawEdge(ctx as unknown as CanvasRenderingContext2D, e('thin'), 0, 10, 20, 10, true)
    expect(ctx.moveTo.mock.calls).toEqual([[0, 10.5], [0, 9.5]])
  })

  it('keeps both lines of a double border inside a fractional right edge', () => {
    const ctx = context()
    drawEdge(ctx as unknown as CanvasRenderingContext2D, e('double'), 10.8, 0, 10.8, 20, true)
    expect(ctx.moveTo.mock.calls).toEqual([[7.5, 0], [9.5, 0]])
    expect(ctx.lineTo.mock.calls).toEqual([[7.5, 20], [9.5, 20]])
  })
})
