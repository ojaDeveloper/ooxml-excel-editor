import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { buildCfbFixture } from './cfb-fixture'

export const pdfBytes = strToU8('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count 0 /Kids [] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n')

export function nativeRecord(file: string, data: Uint8Array): Uint8Array {
  const name = strToU8(file + '\0')
  const path = strToU8('C:\\test\\' + file + '\0')
  const cmd = strToU8('C:\\test\\file\0')
  const record = new Uint8Array(6 + name.length + path.length + 8 + cmd.length + 4 + data.length + 2)
  const view = new DataView(record.buffer)
  view.setUint32(0, record.length - 4, true)
  view.setUint16(4, 2, true)
  record.set(name, 6)
  record.set(path, 6 + name.length)
  let offset = 6 + name.length + path.length + 4
  view.setUint32(offset, cmd.length, true)
  offset += 4
  record.set(cmd, offset)
  offset += cmd.length
  view.setUint32(offset, data.length, true)
  record.set(data, offset + 4)
  return record
}

export async function buildAttachmentFixture(): Promise<Uint8Array> {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Attachments', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] })
  sheet.getCell('A1').value = 'Attachments'
  sheet.getColumn(2).width = 32
  sheet.getRow(3).height = 22
  sheet.getRow(4).height = 22
  const parts = unzipSync(new Uint8Array(await workbook.xlsx.writeBuffer()))
  for (const path of ['xl/workbook.xml', 'xl/styles.xml', 'xl/sharedStrings.xml']) {
    const xml = strFromU8(parts[path]).replace(/<\/?([a-zA-Z][\w-]*)(?=[\s/>])/g, (tag) =>
      tag.startsWith('</') ? '</x:' + tag.slice(2) : '<x:' + tag.slice(1))
    parts[path] = strToU8(xml.replace(/ xmlns="http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main"/, (ns) => ns.replace('xmlns', 'xmlns:x')))
  }
  const sheetPath = 'xl/worksheets/sheet1.xml'
  const relationshipNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const object = (id: number, row: number) =>
    `<oleObject r:id="rId${id}" shapeId="${1024 + id}" progId="Package"><objectPr><anchor><from><col>1</col><colOff>9525</colOff><row>${row}</row><rowOff>9525</rowOff></from><to><col>1</col><colOff>1714500</colOff><row>${row}</row><rowOff>219075</rowOff></to></anchor></objectPr></oleObject>`
  const contents = `<oleObjects xmlns:r="${relationshipNS}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">
    <mc:AlternateContent><mc:Choice Requires="x14">${object(1, 2)}</mc:Choice><mc:Fallback><oleObject r:id="rId1" shapeId="1025"/></mc:Fallback></mc:AlternateContent>
    ${object(2, 3)}${object(3, 4)}${object(4, 5)}</oleObjects>`
  parts[sheetPath] = strToU8(strFromU8(parts[sheetPath]).replace('</worksheet>', contents + '</worksheet>'))
  const rels = [1, 2, 3, 4].map((id) => `<Relationship Id="rId${id}" Type="${relationshipNS}/oleObject" Target="../embeddings/oleObject${id}.bin"${id === 4 ? ' TargetMode="External"' : ''}/>`).join('')
  parts['xl/worksheets/_rels/sheet1.xml.rels'] = strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`)
  parts['xl/embeddings/oleObject1.bin'] = buildCfbFixture('\x01Ole10Native', nativeRecord('验收.pdf', pdfBytes), 4096)
  parts['xl/embeddings/oleObject2.bin'] = buildCfbFixture('\x01Ole10Native', nativeRecord('readme.txt', strToU8('attachment text')))
  parts['xl/embeddings/oleObject3.bin'] = parts['xl/embeddings/oleObject1.bin'].subarray(0, 8)
  parts['xl/embeddings/oleObject4.bin'] = parts['xl/embeddings/oleObject1.bin']
  return zipSync(parts)
}
