import { describe, it, expect } from 'vitest'
import { parseImageDpi, computeInsertSize } from '../image-dpi'

/** 造一个带 pHYs 的最小 PNG 头(签名 + IHDR 占位 + pHYs)。ppuX 米制,unit=1。 */
function pngWithDpi(dpi: number): Uint8Array {
  const ppu = Math.round(dpi / 0.0254) // px/inch → px/meter
  const bytes: number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] // 签名
  const chunk = (type: string, data: number[]) => {
    const len = data.length
    bytes.push((len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255)
    for (const c of type) bytes.push(c.charCodeAt(0))
    bytes.push(...data)
    bytes.push(0, 0, 0, 0) // 假 CRC
  }
  chunk('IHDR', new Array(13).fill(0))
  chunk('pHYs', [(ppu >>> 24) & 255, (ppu >>> 16) & 255, (ppu >>> 8) & 255, ppu & 255, (ppu >>> 24) & 255, (ppu >>> 16) & 255, (ppu >>> 8) & 255, ppu & 255, 1])
  return new Uint8Array(bytes)
}

/** 造带 JFIF APP0 的最小 JPEG 头(units=1 dpi)。 */
function jpegWithDpi(dpi: number): Uint8Array {
  const b: number[] = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10] // SOI + APP0 + len(16)
  b.push(0x4a, 0x46, 0x49, 0x46, 0x00) // 'JFIF\0'
  b.push(1, 1) // 版本
  b.push(1) // units = dpi
  b.push((dpi >> 8) & 255, dpi & 255) // Xdensity
  b.push((dpi >> 8) & 255, dpi & 255) // Ydensity
  b.push(0, 0) // thumb 0x0
  return new Uint8Array(b)
}

describe('parseImageDpi', () => {
  it('PNG pHYs → DPI(96/300)', () => {
    expect(parseImageDpi(pngWithDpi(96), 'image/png')).toBe(96)
    expect(parseImageDpi(pngWithDpi(300), 'image/png')).toBeGreaterThanOrEqual(299)
  })
  it('JPEG JFIF → DPI(72/150)', () => {
    expect(parseImageDpi(jpegWithDpi(72), 'image/jpeg')).toBe(72)
    expect(parseImageDpi(jpegWithDpi(150), 'image/jpeg')).toBe(150)
  })
  it('无元数据 / 其它格式 → null', () => {
    expect(parseImageDpi(new Uint8Array([1, 2, 3, 4]), 'image/gif')).toBeNull()
    expect(parseImageDpi(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png')).toBeNull()
  })
})

describe('computeInsertSize — 物理尺寸 + 上限', () => {
  it('DPI=96 → 等于原始像素', () => {
    expect(computeInsertSize({ width: 200, height: 100 }, 96)).toEqual({ width: 200, height: 100 })
  })
  it('DPI=192(高清)→ 物理尺寸减半', () => {
    expect(computeInsertSize({ width: 400, height: 200 }, 192)).toEqual({ width: 200, height: 100 })
  })
  it('null DPI → 当 96', () => {
    expect(computeInsertSize({ width: 50, height: 20 }, null)).toEqual({ width: 50, height: 20 })
  })
  it('超大图 → 最长边拦截到 600px、等比', () => {
    const r = computeInsertSize({ width: 4000, height: 3000 }, 96, 600)
    expect(Math.max(r.width, r.height)).toBe(600)
    expect(r.width / r.height).toBeCloseTo(4000 / 3000, 1) // 保持比例
  })
})
