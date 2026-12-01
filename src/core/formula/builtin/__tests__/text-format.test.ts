import { expect, it } from 'vitest'
import { BuiltinFormulaEngine } from '../index'
import { jsonToWorkbook } from '../../../loader-json'

it('TEXT applies the format code rather than converting to unformatted text', () => {
  const engine = new BuiltinFormulaEngine()
  engine.setSheets({ ...jsonToWorkbook([[0]]), date1904: true })
  engine.setCell(0, 0, 0, '=TEXT(0.1234,"0.0%")')
  engine.setCell(0, 0, 1, '=TEXT(1234.5,"#,##0.00")')
  engine.setCell(0, 0, 2, '=TEXT(1,"yyyy-mm-dd")')
  engine.setCell(0, 0, 3, '=TEXT(1/0,"0")')
  engine.setCell(0, 0, 4, '=TEXT(1)')
  expect(engine.getValue(0, 0, 0)).toBe('12.3%')
  expect(engine.getValue(0, 0, 1)).toBe('1,234.50')
  expect(engine.getValue(0, 0, 2)).toBe('1904-01-02')
  expect(engine.getValue(0, 0, 3)).toBe('#DIV/0!')
  expect(engine.getValue(0, 0, 4)).toBe('#VALUE!')
})
