import ExcelJS from 'exceljs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { findValidationRuleAt, validateCellValue } from '../../edit/data-validation'
import { workbookToXlsxBytes } from '../../export/xlsx-writer'
import { parseWorkbook } from '..'

const compactRange = { top: 2, left: 2, bottom: 1_048_575, right: 5 }

async function makeFixture() {
  const book = new ExcelJS.Workbook()
  book.addWorksheet('Unaffected').getCell('A1').value = 'First sheet'
  const sheet = book.addWorksheet('001')
  sheet.getCell('C3').value = 'Yes'
  sheet.getCell('J1').value = 'Yes'
  sheet.getCell('J2').value = 'No'
  ;(sheet as any).dataValidations.add('C3:F1048576', {
    type: 'list', formulae: ['$J$1:$J$1048576'], allowBlank: true,
    showErrorMessage: true, errorStyle: 'stop', error: 'Choose Yes & No',
    showInputMessage: true, promptTitle: '001', prompt: 'Choose an option',
  })
  return Uint8Array.from(new Uint8Array(await book.xlsx.writeBuffer())).buffer
}

describe('compact worksheet data validation', () => {
  it('resolves a quoted cross-sheet list without reading values from the current sheet', async () => {
    const book = new ExcelJS.Workbook()
    const ws = book.addWorksheet('Data')
    ws.getCell('A1').value = 'Wrong 1'
    ws.getCell('A2').value = 'Wrong 2'
    ws.getCell('B1').dataValidation = { type: 'list', formulae: ["'it''s! options'!$A$1:$A$2"] }
    ws.getCell('B2').dataValidation = { type: 'list', formulae: ["'Missing'!$A$1:$A$2"] }
    const options = book.addWorksheet("It's! Options")
    options.getCell('A1').value = 'Remote 1'
    options.getCell('A2').value = 'Remote 2'
    const { sheets } = await parseWorkbook(await book.xlsx.writeBuffer())

    const rule = findValidationRuleAt(sheets[0], 0, 1)!
    expect(rule.options).toEqual(['Remote 1', 'Remote 2'])
    expect(validateCellValue(rule, 'Wrong 1')?.errorStyle).toBe('stop')
    expect(validateCellValue(rule, 'Remote 2')).toBeNull()
    const unresolved = findValidationRuleAt(sheets[0], 1, 1)!
    expect(unresolved.options).toBeUndefined()
    expect(validateCellValue(unresolved, 'Not independently verifiable')).toBeNull()
  })

  it('keeps a four-column range and its sparse list source without creating cells', async () => {
    const { sheets } = await parseWorkbook(await makeFixture())
    expect(sheets[0].dataValidationRules).toHaveLength(0)
    const sheet = sheets[1]
    expect(sheet.name).toBe('001')
    expect(sheet.dimension.rows).toBe(3)
    expect(sheet.cells.size).toBe(3)
    expect(sheet.dataValidations).toEqual([compactRange])
    expect(sheet.dataValidationRules).toHaveLength(1)
    const rule = findValidationRuleAt(sheet, 1_048_575, 5)!
    expect(rule).toMatchObject({
      range: compactRange, options: ['Yes', 'No'], allowBlank: true,
      formulae: ['$J$1:$J$1048576'], promptTitle: '001', prompt: 'Choose an option',
      showInputMessage: true,
    })
    expect(findValidationRuleAt(sheet, 1, 2)).toBeUndefined()
    expect(findValidationRuleAt(sheet, 2, 6)).toBeUndefined()
    expect(validateCellValue(rule, 'No')).toBeNull()
    expect(validateCellValue(rule, 'Invalid')).toMatchObject({ errorStyle: 'stop', message: 'Choose Yes & No' })
  })

  it('keeps disjoint sqref segments as ranges and resolves later overlapping rules first', async () => {
    const files = unzipSync(new Uint8Array(await makeFixture()))
    const path = 'xl/worksheets/sheet2.xml'
    const xml = strFromU8(files[path]).replace('sqref="C3:F1048576"', 'sqref="$C$3:$F$1048576 A2"')
      .replace('</dataValidations>', '<dataValidation type="whole" sqref="C3"><formula1>1</formula1><formula2>4</formula2></dataValidation></dataValidations>')
    files[path] = strToU8(xml)
    const sheet = (await parseWorkbook(zipSync(files))).sheets[1]
    expect(sheet.dataValidationRules).toHaveLength(3)
    expect(findValidationRuleAt(sheet, 1, 0)?.type).toBe('list')
    expect(findValidationRuleAt(sheet, 2, 2)).toMatchObject({ type: 'whole', formulae: [1, 4], operator: 'between' })
    expect(findValidationRuleAt(sheet, 3, 2)?.type).toBe('list')
  })

  it.each(['rebuild', 'overlay'] as const)('roundtrips the validation through %s export', async fidelity => {
    const sourceBuffer = await makeFixture()
    const book = await parseWorkbook(sourceBuffer)
    const output = await workbookToXlsxBytes(book, { fidelity, sourceBuffer })
    const sheet = (await parseWorkbook(output)).sheets[1]
    expect(sheet.cells.size).toBe(3)
    expect(sheet.dataValidationRules).toEqual(book.sheets[1].dataValidationRules)
  })
})
