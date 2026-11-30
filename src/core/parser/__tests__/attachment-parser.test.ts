import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { parseWorkbook } from '..'
import { readNativeAttachment } from '../attachment-parser'
import { buildAttachmentFixture, nativeRecord, pdfBytes } from './attachment-fixture'

test('reads original bytes, deduplicates AlternateContent and ignores malformed or external objects', async () => {
  const model = await parseWorkbook(await buildAttachmentFixture())
  const attachments = model.sheets[0].attachments!
  expect(attachments.map(({ fileName, mime, anchor }) => [fileName, mime, anchor.from.row, anchor.from.col])).toEqual([
    ['验收.pdf', 'application/pdf', 2, 1],
    ['readme.txt', 'application/octet-stream', 3, 1],
  ])
  expect(attachments[0].bytes).toEqual(pdfBytes)
})

test('bounds Ole10Native by its declared size and does not trust extensions', () => {
  const fake = nativeRecord('really.pdf', new Uint8Array([1, 2, 3]))
  expect(readNativeAttachment(fake)).toMatchObject({ fileName: 'really.pdf.bin', mime: 'application/octet-stream' })
  expect(readNativeAttachment(fake.subarray(0, fake.length - 1))).toBeUndefined()
  expect(readNativeAttachment(nativeRecord('dir\\test.exe', new Uint8Array([1])))).toMatchObject({ fileName: 'test.exe.bin' })
})

const wpsSample = process.env.OOXML_ATTACHMENT_SAMPLE
test.skipIf(!wpsSample)('reads the five attachments in the local WPS verification workbook', async () => {
  const { sheets } = await parseWorkbook(await readFile(wpsSample!))
  const files = sheets.flatMap((sheet) => sheet.attachments ?? [])
  expect(files.map((f) => [f.fileName, f.anchor.from.row + 1, f.anchor.from.col + 1, f.bytes.length])).toEqual([
    ['brand_multipage.pdf', 12, 2, 31117],
    ['body_multipage.pdf', 13, 2, 37895],
    ['shared_charger.pdf', 16, 2, 46367],
    ['box_multipage.pdf', 17, 2, 42077],
    ['product_manual_over_5mb.pdf', 18, 2, 14413362],
  ])
  expect(files.every((f) => f.mime === 'application/pdf')).toBe(true)
})
