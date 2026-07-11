/**
 * 工作簿保护(审阅选项卡「保护工作簿」)导出回注。1.16.0。
 * ExcelJS 不解析也不写 <workbookProtection>,故在它写出 zip **之后**后处理 xl/workbook.xml,
 * 按 OOXML schema 顺序(workbookPr 之后、bookViews/sheets 之前)插入:
 *   <workbookProtection lockStructure="1" [lockWindows="1"]/>
 * 无工作簿保护 → 原样返回(零开销)。
 *
 * 注:密码 hash(workbookAlgorithmName/HashValue/SaltValue/SpinCount)本版不写 ——
 * lockStructure 已让 Excel/WPS 显示「结构已保护」并阻止增删/移动表;密码保真留待后续。
 */
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate'
import type { WorkbookModel } from '../model/types'

const WB_KEY = 'xl/workbook.xml'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** workbook 保护存在且 lockStructure/lockWindows 至少一项开 → 回注;否则原样返回。 */
export function injectWorkbookProtectionIntoZip(zipBytes: Uint8Array, workbook: WorkbookModel): Uint8Array {
  const prot = workbook.protection
  if (!prot || (!prot.lockStructure && !prot.lockWindows)) return zipBytes

  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(zipBytes)
  } catch {
    return zipBytes
  }
  if (!files[WB_KEY]) return zipBytes
  let xml = strFromU8(files[WB_KEY])
  if (/<workbookProtection\b/.test(xml)) return zipBytes // 已有(不重复)

  const attrs: string[] = []
  if (prot.lockStructure) attrs.push('lockStructure="1"')
  if (prot.lockWindows) attrs.push('lockWindows="1"')
  if (prot.raw) {
    for (const k of ['workbookAlgorithmName', 'workbookHashValue', 'workbookSaltValue', 'workbookSpinCount']) {
      const v = prot.raw[k]
      if (v != null) attrs.push(`${k}="${esc(String(v))}"`)
    }
  }
  const node = `<workbookProtection ${attrs.join(' ')}/>`

  // 按 schema 顺序插在 bookViews / sheets 之前(二者必有其一)
  const anchor = xml.search(/<bookViews\b/) >= 0 ? '<bookViews' : '<sheets'
  const idx = xml.indexOf(anchor)
  if (idx < 0) return zipBytes
  xml = xml.slice(0, idx) + node + xml.slice(idx)

  const copy = strToU8(xml)
  files[WB_KEY] = copy
  return zipSync(files)
}
