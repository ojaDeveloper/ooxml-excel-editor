/** Read-only Compound File Binary (OLE2/CFB) stream reader. */

const FREESECT = 0xffffffff
const ENDOFCHAIN = 0xfffffffe
const FATSECT = 0xfffffffd
const DIFSECT = 0xfffffffc

interface DirectoryEntry {
  name: string
  type: number
  start: number
  size: number
}

function u16(v: DataView, off: number): number {
  return v.getUint16(off, true)
}

function u32(v: DataView, off: number): number {
  return v.getUint32(off, true)
}

function decodeDirectoryName(bytes: Uint8Array, length: number): string {
  let out = ''
  const end = Math.max(0, Math.min(length - 2, 64))
  for (let i = 0; i + 1 < end; i += 2) out += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8))
  return out
}

function isChainEnd(id: number): boolean {
  return id === ENDOFCHAIN || id === FREESECT
}

/** Return all named streams. Stream names are kept with their original case. */
export function readCfbStreams(input: ArrayBuffer): Map<string, Uint8Array> {
  const bytes = new Uint8Array(input)
  if (bytes.length < 512) throw new Error('OLE2 文件头不完整。')
  const signature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
  if (!signature.every((n, i) => bytes[i] === n)) throw new Error('不是有效的 OLE2/CFB 文件。')

  const header = new DataView(input, 0, 512)
  const sectorShift = u16(header, 0x1e)
  const miniSectorShift = u16(header, 0x20)
  const sectorSize = 2 ** sectorShift
  const miniSectorSize = 2 ** miniSectorShift
  if ((sectorSize !== 512 && sectorSize !== 4096) || miniSectorSize !== 64)
    throw new Error('不支持的 OLE2 扇区大小。')

  const sectorCount = Math.floor(bytes.length / sectorSize) - 1
  const sector = (id: number): Uint8Array => {
    if (!Number.isInteger(id) || id < 0 || id >= sectorCount) throw new Error('OLE2 扇区链越界，文件可能已损坏。')
    const start = (id + 1) * sectorSize
    return bytes.subarray(start, start + sectorSize)
  }

  const difat: number[] = []
  for (let i = 0; i < 109; i++) {
    const id = u32(header, 0x4c + i * 4)
    if (id !== FREESECT) difat.push(id)
  }
  let nextDifat = u32(header, 0x44)
  const difatSectors = u32(header, 0x48)
  const difatEntries = sectorSize / 4 - 1
  const seenDifat = new Set<number>()
  for (let n = 0; n < difatSectors && !isChainEnd(nextDifat); n++) {
    if (seenDifat.has(nextDifat)) throw new Error('Invalid OLE2 DIFAT chain.')
    seenDifat.add(nextDifat)
    const part = sector(nextDifat)
    const view = new DataView(part.buffer, part.byteOffset, part.byteLength)
    for (let i = 0; i < difatEntries; i++) {
      const id = u32(view, i * 4)
      if (id !== FREESECT) difat.push(id)
    }
    nextDifat = u32(view, sectorSize - 4)
  }

  const fat: number[] = []
  const fatSectorCount = u32(header, 0x2c)
  for (const id of difat.slice(0, fatSectorCount)) {
    if (id === FATSECT || id === DIFSECT || id === FREESECT) continue
    const part = sector(id)
    const view = new DataView(part.buffer, part.byteOffset, part.byteLength)
    for (let i = 0; i < sectorSize; i += 4) fat.push(u32(view, i))
  }
  if (!fat.length) throw new Error('OLE2 FAT 表为空。')

  const chainIds = (start: number, table: number[], limit: number): number[] => {
    const ids: number[] = []
    const seen = new Set<number>()
    let id = start
    while (!isChainEnd(id)) {
      if (id === FATSECT || id === DIFSECT || id < 0 || id >= limit || seen.has(id))
        throw new Error('OLE2 扇区链无效，文件可能已损坏。')
      seen.add(id)
      ids.push(id)
      id = table[id] ?? ENDOFCHAIN
      if (ids.length > limit) throw new Error('OLE2 扇区链过长。')
    }
    return ids
  }

  const readRegular = (start: number, size?: number): Uint8Array => {
    if (isChainEnd(start) || size === 0) return new Uint8Array()
    const ids = chainIds(start, fat, sectorCount)
    const total = size == null ? ids.length * sectorSize : Math.min(size, ids.length * sectorSize)
    const out = new Uint8Array(total)
    let offset = 0
    for (const id of ids) {
      const part = sector(id)
      const take = Math.min(part.length, total - offset)
      out.set(part.subarray(0, take), offset)
      offset += take
      if (offset >= total) break
    }
    return out
  }

  const directoryBytes = readRegular(u32(header, 0x30))
  const entries: DirectoryEntry[] = []
  for (let off = 0; off + 128 <= directoryBytes.length; off += 128) {
    const item = directoryBytes.subarray(off, off + 128)
    const view = new DataView(item.buffer, item.byteOffset, item.byteLength)
    const nameLength = u16(view, 64)
    const type = item[66]
    if (!type || nameLength < 2) continue
    const sizeLow = u32(view, 120)
    const sizeHigh = u32(view, 124)
    if (sizeHigh && sectorSize === 512) throw new Error('OLE2 流过大，超出浏览器可解析范围。')
    entries.push({
      name: decodeDirectoryName(item, nameLength),
      type,
      start: u32(view, 116),
      size: sizeLow + sizeHigh * 0x100000000,
    })
  }
  const root = entries.find((e) => e.type === 5)
  if (!root) throw new Error('OLE2 根目录缺失。')

  const miniFatBytes = readRegular(u32(header, 0x3c), u32(header, 0x40) * sectorSize)
  const miniFat: number[] = []
  if (miniFatBytes.length) {
    const view = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength)
    for (let off = 0; off + 4 <= view.byteLength; off += 4) miniFat.push(u32(view, off))
  }
  const miniStream = readRegular(root.start, root.size)
  const miniCutoff = u32(header, 0x38) || 4096
  const readMini = (start: number, size: number): Uint8Array => {
    if (!size) return new Uint8Array()
    if (!miniFat.length || !miniStream.length) throw new Error('OLE2 MiniFAT 缺失。')
    const ids = chainIds(start, miniFat, miniFat.length)
    if (size > ids.length * miniSectorSize) throw new Error('Truncated OLE2 mini stream.')
    const out = new Uint8Array(size)
    let offset = 0
    for (const id of ids) {
      const begin = id * miniSectorSize
      if (begin + miniSectorSize > miniStream.length) throw new Error('OLE2 MiniFAT 扇区越界。')
      const take = Math.min(miniSectorSize, size - offset)
      out.set(miniStream.subarray(begin, begin + take), offset)
      offset += take
      if (offset >= size) break
    }
    return out
  }

  const streams = new Map<string, Uint8Array>()
  for (const entry of entries) {
    if (entry.type !== 2) continue
    const data = entry.size < miniCutoff ? readMini(entry.start, entry.size) : readRegular(entry.start, entry.size)
    streams.set(entry.name, data)
  }
  return streams
}

export function findCfbStream(streams: Map<string, Uint8Array>, name: string): Uint8Array | undefined {
  const wanted = name.toLowerCase()
  for (const [key, value] of streams) if (key.toLowerCase() === wanted) return value
  return undefined
}
