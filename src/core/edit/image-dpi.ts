/**
 * 从图片文件字节解析 DPI(分辨率),用于**按 WPS/Excel 方式算插入初始尺寸**:
 *   显示像素 = 原始像素 ÷ DPI × 96(96 = Office/屏幕基准逻辑 DPI)。
 * `<img>.naturalWidth` 只给原始像素、拿不到 DPI,故解析文件头:PNG `pHYs` 块 / JPEG JFIF APP0 密度。
 * 解不出(无元数据 / 其它格式)返 null,调用方兜底当 96 DPI。纯字节解析、无浏览器依赖,可单测。
 */

/** PNG:扫 chunk 找 `pHYs`(px/单位 + 单位;单位=1 米)→ DPI。 */
function parsePngDpi(b: Uint8Array): number | null {
  // 8 字节签名后是 chunk:len(4 BE) type(4) data(len) crc(4)
  if (b.length < 8) return null
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let off = 8
  while (off + 12 <= b.length) {
    const len = dv.getUint32(off)
    const type = String.fromCharCode(b[off + 4], b[off + 5], b[off + 6], b[off + 7])
    if (type === 'pHYs') {
      if (off + 8 + 9 > b.length) return null
      const ppuX = dv.getUint32(off + 8) // 每单位像素数(X)
      const unit = b[off + 8 + 8] // 1 = 米
      if (unit === 1 && ppuX > 0) return Math.round(ppuX * 0.0254) // px/米 → px/英寸
      return null
    }
    if (type === 'IDAT' || type === 'IEND') return null // pHYs 必在 IDAT 前
    off += 12 + len
  }
  return null
}

/** JPEG:找 APP0(JFIF)读密度单位 + Xdensity → DPI(单位 1=dpi,2=dpcm)。 */
function parseJpegDpi(b: Uint8Array): number | null {
  if (b.length < 4) return null
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (dv.getUint16(0) !== 0xffd8) return null // SOI
  let off = 2
  while (off + 4 <= b.length) {
    if (b[off] !== 0xff) return null
    const marker = b[off + 1]
    if (marker === 0xda || marker === 0xd9) return null // SOS/EOI:图像数据开始,停
    const len = dv.getUint16(off + 2)
    if (marker === 0xe0 && off + 4 + 12 <= b.length) {
      // 'JFIF\0'(5) 版本(2) 单位(1) Xdensity(2 BE) Ydensity(2)
      if (b[off + 4] === 0x4a && b[off + 5] === 0x46 && b[off + 6] === 0x49 && b[off + 7] === 0x46 && b[off + 8] === 0x00) {
        const units = b[off + 11]
        const xden = dv.getUint16(off + 12)
        if (units === 1 && xden > 0) return xden // dpi
        if (units === 2 && xden > 0) return Math.round(xden * 2.54) // dpcm → dpi
      }
      return null
    }
    off += 2 + len
  }
  return null
}

/** 解析图片 DPI;解不出返 null(调用方兜底 96)。 */
export function parseImageDpi(bytes: Uint8Array, mime: string): number | null {
  try {
    const m = (mime || '').toLowerCase()
    if (m.includes('png')) return parsePngDpi(bytes)
    if (m.includes('jpeg') || m.includes('jpg')) return parseJpegDpi(bytes)
  } catch {
    /* 头部异常 → 兜底 */
  }
  return null
}

/**
 * 按 WPS 方式算图片插入初始显示尺寸:物理尺寸(像素÷DPI×96)+ 上限拦截(最长边不超 `maxPx`,超了等比缩)。
 * `naturalPx` 来自 `<img>.naturalWidth/Height`,`dpi` 由 {@link parseImageDpi} 得(null → 96)。
 */
export function computeInsertSize(
  naturalPx: { width: number; height: number },
  dpi: number | null,
  maxPx = 600,
): { width: number; height: number } {
  const d = dpi && dpi > 0 ? dpi : 96
  const scale = 96 / d
  let w = Math.max(1, naturalPx.width) * scale
  let h = Math.max(1, naturalPx.height) * scale
  const cap = Math.min(1, maxPx / Math.max(w, h)) // 上限拦截:最长边 ≤ maxPx
  w *= cap
  h *= cap
  return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }
}
