import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { buildAttachmentFixture, pdfBytes } from '../src/core/parser/__tests__/attachment-fixture'

async function doubleClickAttachment(page: Page, name: string) {
  const badge = page.getByRole('button', { name, exact: true })
  await expect(badge).toBeVisible()
  const box = (await badge.boundingBox())!
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
  const dialog = page.getByRole('dialog', { name, exact: true })
  await expect(dialog).toBeVisible()
  return dialog
}

for (const [shell, url] of [['Vue 3', '/'], ['React', '/react.html'], ['Vue 2', 'http://localhost:5302/']]) {
  test.use({ deviceScaleFactor: 1.5 })
  test(`${shell}: embedded PDF opens on double-click and downloads original bytes`, async ({ page }) => {
    await page.goto(url)
    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'embedded.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await buildAttachmentFixture()),
    })
    const pdf = await doubleClickAttachment(page, '验收.pdf')
    if (await page.evaluate(() => navigator.pdfViewerEnabled !== false)) {
      await expect(pdf.locator('iframe')).toHaveAttribute('src', /^blob:/)
    }
    const downloading = page.waitForEvent('download')
    await pdf.getByRole('button', { name: '下载附件' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toBe('验收.pdf')
    expect(await readFile((await download.path())!)).toEqual(Buffer.from(pdfBytes))
    await pdf.getByRole('button', { name: '关闭' }).click()
    await expect(pdf).toBeHidden()

    await page.getByRole('button', { name: 'readme.txt', exact: true }).focus()
    await page.keyboard.press('Enter')
    const text = page.getByRole('dialog', { name: 'readme.txt', exact: true })
    await expect(text).toBeVisible()
    await expect(text.locator('iframe')).toHaveCount(0)
    await text.getByRole('button', { name: '关闭' }).click()
    await expect(text).toBeHidden()
  })
}

const sample = process.env.OOXML_ATTACHMENT_SAMPLE
test('opens and downloads all five files from the original WPS workbook', async ({ page }) => {
  test.skip(!sample, 'Set OOXML_ATTACHMENT_SAMPLE to the local WPS fixture.')
  await page.goto('/')
  await page.locator('input[type="file"]').first().setInputFiles(sample!)
  const names = ['brand_multipage.pdf', 'body_multipage.pdf', 'shared_charger.pdf', 'box_multipage.pdf', 'product_manual_over_5mb.pdf']
  const rows = [11, 12, 15, 16, 17]
  await expect(page.locator('.ooxml-attachment')).toHaveCount(5)
  const expected = await page.evaluate(async () => {
    const files = (window as any).__excelViewer.getWorkbook().sheets.flatMap((sheet: any) => sheet.attachments ?? [])
    return Promise.all(files.map(async (file: any) => {
      const hash = await crypto.subtle.digest('SHA-256', file.bytes)
      return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('')
    }))
  })
  expect(expected).toHaveLength(5)
  for (const [i, name] of names.entries()) {
    await page.evaluate((row) => (window as any).__excelViewer.scrollToCell(row, 1), rows[i])
    const dialog = await doubleClickAttachment(page, name)
    const downloading = page.waitForEvent('download')
    await dialog.getByRole('button', { name: '下载附件' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toBe(name)
    expect(createHash('sha256').update(await readFile((await download.path())!)).digest('hex')).toBe(expected[i])
    await dialog.getByRole('button', { name: '关闭' }).click()
    await expect(dialog).toBeHidden()
  }
})
