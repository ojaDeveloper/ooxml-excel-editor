import type ExcelJS from 'exceljs'
import { strFromU8, strToU8, zipSync } from 'fflate'
import type { RawPackage } from './raw-xml'
import { DATA_VALIDATION_READ_OPTIONS, loadCompactDataValidations } from './data-validation-parser'

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const EXCELJS_PART = /^xl\/(?:workbook|styles|sharedStrings|worksheets\/[^/]+)\.xml$/
// Skip comments, CDATA and processing instructions. A '>' in a quoted attribute is not a tag end.
const XML_MARKUP = /<!--[^]*?-->|<!\[CDATA\[[^]*?\]\]>|<\?[^]*?\?>|<\/?[A-Za-z_][\w.:-]*(?:[^>"']|"[^"]*"|'[^']*')*>/g

/** ExcelJS matches these SpreadsheetML elements by literal tag name rather than namespace. */
export function excelJsInput(pkg: RawPackage, original: ArrayBuffer): ArrayBuffer {
  const changed: Record<string, Uint8Array> = {}
  for (const path of pkg.list('xl/')) {
    if (!EXCELJS_PART.test(path)) continue
    const bytes = pkg.bytes(path)
    if (!bytes) continue
    const head = strFromU8(bytes.subarray(0, 8192), true)
    const root = /^\s*(?:\xef\xbb\xbf)?\s*(?:<\?xml[^]*?\?>\s*)?(?:<!--[^]*?-->\s*)*<([\w.-]+):[\w.-]+\b(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(head)
    if (!root) continue
    const prefix = root[1]
    const declared = Array.from(root[0].matchAll(/\sxmlns:([\w.-]+)=(["'])([^"']+)\2/g))
    if (!declared.some(([, name, , uri]) => name === prefix && uri === MAIN_NS)) continue
    let first = true
    const normalized = strFromU8(bytes).replace(XML_MARKUP, (tag) => {
      const opening = '<' + prefix + ':'
      const closing = '</' + prefix + ':'
      if (tag.startsWith(closing)) return '</' + tag.slice(closing.length)
      if (!tag.startsWith(opening)) return tag
      const result = '<' + tag.slice(opening.length)
      if (!first) return result
      first = false
      return /\sxmlns\s*=/.test(result) ? result : result.replace(/^<[\w.-]+/, `$& xmlns="${MAIN_NS}"`)
    })
    changed[path] = strToU8(normalized)
  }
  return Object.keys(changed).length ? zipSync({ ...pkg.files, ...changed }, { level: 0 }).buffer as ArrayBuffer : original
}

export async function loadExcelJsWorkbook(wb: ExcelJS.Workbook, pkg: RawPackage, original: ArrayBuffer): Promise<void> {
  await wb.xlsx.load(excelJsInput(pkg, original), DATA_VALIDATION_READ_OPTIONS)
  loadCompactDataValidations(pkg, wb)
}
