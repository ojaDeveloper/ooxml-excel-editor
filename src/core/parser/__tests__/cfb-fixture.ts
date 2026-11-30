function writeDirectoryEntry(target: Uint8Array, slot: number, name: string, type: number, start: number, size: number, child = 0xffffffff): void {
  const off = slot * 128
  const view = new DataView(target.buffer, target.byteOffset + off, 128)
  for (let i = 0; i < name.length; i++) view.setUint16(i * 2, name.charCodeAt(i), true)
  view.setUint16(name.length * 2, 0, true)
  view.setUint16(64, (name.length + 1) * 2, true)
  target[off + 66] = type
  target[off + 67] = 1
  view.setUint32(68, 0xffffffff, true); view.setUint32(72, 0xffffffff, true); view.setUint32(76, child, true)
  view.setUint32(116, start, true); view.setUint32(120, size, true); view.setUint32(124, 0, true)
}

export function buildCfbFixture(name: string, bytes: Uint8Array, sectorSize = 512) {
  const streamSize = Math.max(4096, bytes.length)
  const streamSectors = Math.ceil(streamSize / sectorSize)
  const fatSector = streamSectors + 1
  if (fatSector >= sectorSize / 4) throw new Error('Test fixture exceeds one FAT sector.')
  const out = new Uint8Array((fatSector + 2) * sectorSize)
  const header = new DataView(out.buffer, 0, 512)
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0)
  header.setUint16(24, 0x003e, true); header.setUint16(26, sectorSize === 512 ? 3 : 4, true); header.setUint16(28, 0xfffe, true)
  header.setUint16(30, Math.log2(sectorSize), true); header.setUint16(32, 6, true)
  header.setUint32(40, sectorSize === 512 ? 0 : 1, true)
  header.setUint32(44, 1, true); header.setUint32(48, 0, true); header.setUint32(56, 4096, true)
  header.setUint32(60, 0xfffffffe, true); header.setUint32(64, 0, true)
  header.setUint32(68, 0xfffffffe, true); header.setUint32(72, 0, true)
  for (let i = 0; i < 109; i++) header.setUint32(76 + i * 4, i === 0 ? fatSector : 0xffffffff, true)

  const directory = out.subarray(sectorSize, 2 * sectorSize)
  writeDirectoryEntry(directory, 0, 'Root Entry', 5, 0xfffffffe, 0, 1)
  writeDirectoryEntry(directory, 1, name, 2, 1, streamSize)
  out.set(bytes, 2 * sectorSize)

  const fatOffset = (fatSector + 1) * sectorSize
  const fat = new DataView(out.buffer, fatOffset, sectorSize)
  for (let i = 0; i < sectorSize / 4; i++) fat.setUint32(i * 4, 0xffffffff, true)
  fat.setUint32(0, 0xfffffffe, true)
  for (let i = 1; i < streamSectors; i++) fat.setUint32(i * 4, i + 1, true)
  fat.setUint32(streamSectors * 4, 0xfffffffe, true)
  fat.setUint32(fatSector * 4, 0xfffffffd, true)
  return out
}
