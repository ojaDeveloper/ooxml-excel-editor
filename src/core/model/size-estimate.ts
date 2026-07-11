/**
 * 工作簿"数据体积"估算(框架无关、确定性、可复现)。
 *
 * ⚠️ 重要:这是"我们的**模型数据结构**有多大"(图片/媒体字节精确累加,单元格/字符串/样式按条目估算),
 * **不等于真实 JS 堆占用** —— JS 对象有额外壳开销、V8 会内联/去重/优化,实际驻留堆通常是本值的 1.5~3 倍。
 * 用途:给用户一个"这个文件数据量大概多大"的跨浏览器一致参考值。真实堆用 `performance.memory`(仅 Chromium、整页、粗)。
 */
import type { WorkbookModel } from './types'

/** 每个 CellModel 的固定开销估算(Map entry + 对象壳 + 固定数字字段),字节。 */
const CELL_OVERHEAD = 56
/** 每条样式(CellStyle:font/fill/borders/对齐/数字格式…)估算字节。 */
const STYLE_BYTES = 200
/** JS 字符串按 UTF-16 存,每字符 2 字节。 */
const s16 = (s: string | undefined | null): number => (s ? s.length * 2 : 0)

/** 估算工作簿模型数据体积(字节)。见文件头注意事项:是数据体积估算,非真实堆。 */
export function estimateWorkbookBytes(wb: WorkbookModel): number {
  let bytes = 0
  for (const sheet of wb.sheets) {
    for (const cell of sheet.cells.values()) {
      bytes += CELL_OVERHEAD
      const raw = cell.raw
      if (typeof raw === 'string') bytes += s16(raw)
      else if (typeof raw === 'number') bytes += 8
      else if (typeof raw === 'boolean') bytes += 4
      else if (raw instanceof Date) bytes += 8
      if (cell.formula) bytes += s16(cell.formula)
      if (cell.hyperlink) bytes += s16(cell.hyperlink)
      if (cell.comment) bytes += s16(cell.comment)
      if (cell.dispImgId) bytes += s16(cell.dispImgId)
      if (cell.rich) for (const r of cell.rich) bytes += s16(r.text) + 40
    }
    bytes += sheet.styles.length * STYLE_BYTES
    bytes += sheet.merges.length * 40
    bytes += sheet.columns.size * 40
    bytes += sheet.rows.size * 40
    for (const im of sheet.images) bytes += im.bytes?.length ?? 0 // 图片字节精确
    if (sheet.background?.bytes) bytes += sheet.background.bytes.length
  }
  if (wb.cellImages) for (const ci of wb.cellImages.values()) bytes += ci.bytes?.length ?? 0 // WPS 内嵌图字节精确
  return bytes
}

/** 字节 → 人类可读(B / KB / MB)。null/undefined → '—'。 */
export function formatBytes(n: number | null | undefined): string {
  if (n == null || !isFinite(n) || n < 0) return '—'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** 读当前 JS 堆已用字节(仅 Chromium 的 performance.memory;不可用返 null)。整页口径、粗。 */
export function readHeapUsed(): number | null {
  if (typeof performance === 'undefined') return null
  const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory
  return typeof mem?.usedJSHeapSize === 'number' ? mem.usedJSHeapSize : null
}
