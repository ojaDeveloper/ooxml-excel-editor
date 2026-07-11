/**
 * 工作表背景图片(WPS「背景」)导出回注。1.16.0。
 * ExcelJS 无 worksheet.background API,故在它写出 zip **之后**做后处理:
 *   - xl/media/wsbgN.ext                原图字节
 *   - xl/worksheets/_rels/sheetN.xml.rels  加 image 关系
 *   - xl/worksheets/sheetN.xml           末尾加 <picture r:id="…"/>(worksheet 背景图,OOXML 标准)
 *   - [Content_Types].xml                补图片扩展名 Default
 * 无背景(或全缺字节)→ 原样返回(零开销)。水印(watermark)仅屏幕显示,不在此导出。
 */
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate'
import type { WorkbookModel } from '../model/types'

const IMAGE_REL_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'
const MIME_TO_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/bmp': 'bmp' }

function put(files: Record<string, Uint8Array>, key: string, data: Uint8Array): void {
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  files[key] = copy
}
/** data:URL → { bytes, mime };非 data 返 null。 */
function dataUrlToBytes(src: string): { bytes: Uint8Array; mime: string } | null {
  const m = /^data:([^;,]+)(?:;base64)?,(.*)$/s.exec(src)
  if (!m) return null
  try {
    const bin = atob(m[2])
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return { bytes, mime: m[1] }
  } catch {
    return null
  }
}
/** 生成一个不与现有 rels 冲突的 rId。 */
function nextRid(relsXml: string): string {
  let max = 0
  for (const m of relsXml.matchAll(/Id="rId(\d+)"/g)) max = Math.max(max, Number(m[1]))
  return 'rId' + (max + 1)
}
function sheetNum(key: string): number {
  const m = /sheet(\d+)\.xml$/.exec(key)
  return m ? Number(m[1]) : 0
}

/**
 * 按**工作簿显示顺序**(= 模型 sheet 顺序)解析出每个 sheet 对应的物理 `xl/worksheets/sheetN.xml` 文件。
 * 走 workbook.xml `<sheets>` 的 r:id 顺序 → workbook.xml.rels 的 rId→Target 映射,而非按文件编号定位
 * (源件在编辑器里重排过 sheet 时,显示顺序 ≠ 文件编号,positional 会挂错表)。解析失败返 null,调用方回退 positional。
 */
function resolveSheetFilesInOrder(files: Record<string, Uint8Array>): string[] | null {
  const wbKey = 'xl/workbook.xml'
  const relsKey = 'xl/_rels/workbook.xml.rels'
  if (!files[wbKey] || !files[relsKey]) return null
  const wbXml = strFromU8(files[wbKey])
  const relsXml = strFromU8(files[relsKey])
  // rId → Target(归一到 xl/… 绝对键)
  const ridToFile: Record<string, string> = {}
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*\bId="([^"]+)"[^>]*\bTarget="([^"]+)"[^>]*\/?>/g)) {
    let target = m[2].replace(/^\//, '') // "/xl/worksheets/…" → "xl/worksheets/…"
    if (!target.startsWith('xl/')) target = 'xl/' + target // "worksheets/…"(相对 xl/)
    ridToFile[m[1]] = target
  }
  const ordered: string[] = []
  for (const m of wbXml.matchAll(/<sheet\b[^>]*\/?>/g)) {
    const rid = /\br:id="([^"]+)"/.exec(m[0])?.[1] ?? /\br:embed="([^"]+)"/.exec(m[0])?.[1]
    const file = rid ? ridToFile[rid] : undefined
    if (!file || !files[file]) return null // 有 sheet 解析不出 → 整体回退
    ordered.push(file)
  }
  return ordered.length ? ordered : null
}

/** 把各表背景图回注进 zip 字节。 */
export function injectBackgroundsIntoZip(zipBytes: Uint8Array, workbook: WorkbookModel): Uint8Array {
  const targets = workbook.sheets
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.background && (s.background.bytes || s.background.src?.startsWith('data:')))
  if (!targets.length) return zipBytes

  const files: Record<string, Uint8Array> = unzipSync(zipBytes)
  // 优先按 workbook.xml <sheets> 顺序 + rels 映射(重排过 sheet 也不挂错表);解析失败回退按文件编号排序
  const sheetFiles = resolveSheetFilesInOrder(files)
    ?? Object.keys(files).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => sheetNum(a) - sheetNum(b))
  const exts = new Set<string>()
  let mediaIdx = Object.keys(files).filter((k) => /^xl\/media\//.test(k)).length

  for (const { s, i } of targets) {
    const sheetFile = sheetFiles[i]
    if (!sheetFile) continue
    const bg = s.background!
    let bytes = bg.bytes
    let mime = bg.mime
    if (!bytes && bg.src?.startsWith('data:')) {
      const d = dataUrlToBytes(bg.src)
      if (d) { bytes = d.bytes; mime = mime || d.mime }
    }
    if (!bytes) continue
    const ext = MIME_TO_EXT[(mime || 'image/png').toLowerCase()] || 'png'
    exts.add(ext)
    mediaIdx++
    const mediaName = `wsbg${mediaIdx}.${ext}`
    put(files, `xl/media/${mediaName}`, bytes)

    // 关系
    const relsKey = sheetFile.replace('xl/worksheets/', 'xl/worksheets/_rels/') + '.rels'
    let relsXml = files[relsKey]
      ? strFromU8(files[relsKey])
      : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'
    const rid = nextRid(relsXml)
    relsXml = relsXml.replace('</Relationships>', `<Relationship Id="${rid}" Type="${IMAGE_REL_TYPE}" Target="../media/${mediaName}"/></Relationships>`)
    files[relsKey] = strToU8(relsXml)

    // sheet xml:去掉已有 <picture>,在 </worksheet> 前加(picture 必须是 worksheet 的最后子元素之一)
    let sx = strFromU8(files[sheetFile])
    sx = sx.replace(/<picture[^>]*\/>/g, '')
    sx = sx.replace('</worksheet>', `<picture r:id="${rid}"/></worksheet>`)
    files[sheetFile] = strToU8(sx)
  }

  // Content_Types:补图片扩展名 Default
  const ctKey = '[Content_Types].xml'
  if (files[ctKey]) {
    let ct = strFromU8(files[ctKey])
    for (const ext of exts) {
      if (!new RegExp(`Extension="${ext}"`, 'i').test(ct)) {
        const contentType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`
        ct = ct.replace('</Types>', `<Default Extension="${ext}" ContentType="${contentType}"/></Types>`)
      }
    }
    files[ctKey] = strToU8(ct)
  }

  return zipSync(files)
}
