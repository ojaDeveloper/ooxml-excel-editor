import type { AnchorCell, EmbeddedAttachment, SheetModel } from '../model/types'
import { basename, parseRels, resolvePath, toArray, type RawPackage } from './raw-xml'

const DEFAULT_WIDTH_EMU = 160 * 9525
const DEFAULT_HEIGHT_EMU = 24 * 9525
type Payload = Pick<EmbeddedAttachment, 'fileName' | 'mime' | 'bytes'>

function nameOnly(raw: string): string {
  return raw.split(/[/\\]/).pop()?.replace(/[\u0000-\u001f\u007f<>:"|?*\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 200) ?? ''
}

function nativeString(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gb18030').decode(bytes)
  }
}

function filePayload(bytes: Uint8Array, sourceName: string): Payload | undefined {
  if (!bytes.length) return
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d
  let fileName = nameOnly(sourceName).replace(/[. ]+$/, '') || 'attachment'
  if (isPdf && !/\.pdf$/i.test(fileName)) fileName += '.pdf'
  if (!isPdf && (!/\.[a-z0-9]+$/i.test(fileName) || /\.(?:pdf|exe|com|scr|pif|bat|cmd|msi|lnk|url|js|jse|vbs|vbe|hta|ps1|reg|cpl|dll|sct)$/i.test(fileName))) fileName += '.bin'
  return { bytes, fileName, mime: isPdf ? 'application/pdf' : 'application/octet-stream' }
}

/** OLE Package's parsed Ole10Native record; all offsets are bounded by its own length. */
export function readNativeAttachment(stream: Uint8Array): Payload | undefined {
  if (stream.length < 6) return
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength)
  const end = view.getUint32(0, true) + 4
  if (end > stream.length || end < 6 || view.getUint16(4, true) !== 2) return
  let p = 6
  const readZ = () => {
    const zero = stream.subarray(p, Math.min(end, p + 32768)).indexOf(0)
    if (zero < 0) return
    const value = nativeString(stream.subarray(p, p + zero))
    p += zero + 1
    return value
  }
  const label = readZ()
  const path = readZ()
  if (label === undefined || path === undefined || p + 8 > end) return
  const commandLength = view.getUint32(p + 4, true)
  p += 8 + commandLength
  if (p + 4 > end) return
  const length = view.getUint32(p, true)
  p += 4
  if (!length || p + length > end) return
  const data = stream.subarray(p, p + length)
  p += length
  const readWide = () => {
    if (p + 4 > end) return
    const length = view.getUint32(p, true) * 2
    p += 4
    if (length > 65536 || p + length > end) { p = end; return }
    const value = new TextDecoder('utf-16le').decode(stream.subarray(p, p + length)).replace(/\0.*$/, '')
    p += length
    return value
  }
  readWide() // command, never executed or exposed
  const wideLabel = readWide()
  const widePath = readWide()
  return filePayload(data, nameOnly(wideLabel || '') || nameOnly(widePath || '') || nameOnly(label) || path)
}

function cell(node: any): AnchorCell | undefined {
  if (!node || node.row === undefined || node.col === undefined) return
  const row = Number(node.row), col = Number(node.col)
  const rowOffEmu = Number(node.rowOff ?? 0), colOffEmu = Number(node.colOff ?? 0)
  if (!Number.isInteger(row) || row < 0 || row >= 1048576 || !Number.isInteger(col) || col < 0 || col >= 16384 ||
      ![rowOffEmu, colOffEmu].every((v) => Number.isSafeInteger(v) && Math.abs(v) <= 0x7fffffff)) return
  return { row, col, rowOffEmu, colOffEmu }
}

function anchorsInDrawing(pkg: RawPackage, sheetPath: string, worksheet: any): Map<string, EmbeddedAttachment['anchor']> {
  const out = new Map<string, EmbeddedAttachment['anchor']>()
  const rid = toArray(worksheet.drawing)[0]?.['@_id']
  const path = rid && parseRels(pkg, sheetPath)[rid]
  const drawing = path ? pkg.parse(path)?.wsDr : undefined
  for (const a of [...toArray(drawing?.twoCellAnchor), ...toArray(drawing?.oneCellAnchor)]) {
    const id = a.pic?.nvPicPr?.cNvPr?.['@_id'] ?? a.sp?.nvSpPr?.cNvPr?.['@_id']
    const from = cell(a.from)
    if (id == null || !from) continue
    out.set(String(id), { from, to: cell(a.to), extWidthEmu: DEFAULT_WIDTH_EMU, extHeightEmu: DEFAULT_HEIGHT_EMU })
  }
  return out
}

export async function attachEmbeddedFiles(pkg: RawPackage, sheets: SheetModel[]): Promise<void> {
  const bookPath = 'xl/workbook.xml'
  const bookRels = parseRels(pkg, bookPath)
  const paths = new Map(toArray(pkg.parse(bookPath)?.workbook?.sheets?.sheet)
    .map((node) => [String(node['@_name']), bookRels[node['@_id']]] as const))
  for (const sheet of sheets) {
    const sheetPath = paths.get(sheet.name)
    if (!sheetPath) continue
    const worksheet = pkg.parse(sheetPath)?.worksheet
    const list = worksheet?.oleObjects
    if (!list) continue
    const dir = sheetPath.slice(0, sheetPath.lastIndexOf('/'))
    const rels = toArray(pkg.parse(`${dir}/_rels/${basename(sheetPath)}.rels`)?.Relationships?.Relationship)
    const parts = new Map<string, string>()
    for (const rel of rels) {
      const target = rel['@_Target']
      if (typeof target !== 'string' || rel['@_TargetMode'] === 'External' || !/\/(?:oleObject|package)$/.test(String(rel['@_Type']))) continue
      parts.set(String(rel['@_Id']), resolvePath(dir, target))
    }
    const alternatives = toArray(list.AlternateContent)
    const objects = [...toArray(list.oleObject), ...alternatives.flatMap((a) => {
      const preferred = toArray(a.Choice).flatMap((c) => toArray(c.oleObject))
      return preferred.length ? preferred : toArray(a.Fallback?.oleObject)
    })]
    const seen = new Set<string>()
    const attachments: EmbeddedAttachment[] = []
    let drawingAnchors: ReturnType<typeof anchorsInDrawing> | undefined
    for (const obj of objects) {
      const rid = String(obj['@_id'] ?? '')
      const shapeId = obj['@_shapeId'] == null ? undefined : String(obj['@_shapeId'])
      const path = parts.get(rid)
      if (!path || seen.has(`${rid}:${shapeId ?? ''}`)) continue
      const source = pkg.bytes(path)
      if (!(source instanceof Uint8Array)) continue
      const node = obj.objectPr?.anchor
      const from = cell(node?.from)
      const anchor = from ? { from, to: cell(node?.to), extWidthEmu: DEFAULT_WIDTH_EMU, extHeightEmu: DEFAULT_HEIGHT_EMU }
        : shapeId && (drawingAnchors ??= anchorsInDrawing(pkg, sheetPath, worksheet)).get(shapeId)
      if (!anchor) continue
      try {
        let payload: Payload | undefined
        if (source[0] === 0xd0 && source[1] === 0xcf) {
          const { readCfbStreams, findCfbStream } = await import('./cfb')
          const buffer = source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength) as ArrayBuffer
          const streams = readCfbStreams(buffer)
          const native = findCfbStream(streams, '\x01Ole10Native')
          const contents = findCfbStream(streams, 'CONTENTS')
          if (native) payload = readNativeAttachment(native)
          if (!payload && contents?.[0] === 0x25) {
            const pdf = filePayload(contents, basename(path).replace(/\.bin$/i, ''))
            if (pdf?.mime === 'application/pdf') payload = pdf
          }
        } else {
          payload = filePayload(source, basename(path))
        }
        if (!payload) continue
        attachments.push({ ...payload, shapeId, anchor })
        seen.add(`${rid}:${shapeId ?? ''}`)
      } catch {
        // One malformed embedded object must not hide the other files or the workbook.
      }
    }
    if (attachments.length) sheet.attachments = attachments.sort((a, b) =>
      a.anchor.from.row - b.anchor.from.row || a.anchor.from.col - b.anchor.from.col)
  }
}
