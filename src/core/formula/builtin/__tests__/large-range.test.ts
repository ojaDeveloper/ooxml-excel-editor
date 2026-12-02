import { expect, it } from 'vitest'
import { BuiltinFormulaEngine } from '../index'
import { jsonToWorkbook } from '../../../loader-json'

it('evaluates MIN and MAX over a range larger than the JS argument limit', () => {
  const engine = new BuiltinFormulaEngine()
  engine.setSheets(jsonToWorkbook(Array.from({ length: 200000 }, (_, i) => [i - 4])))
  engine.setCell(0, 0, 1, '=MIN(A1:A200000)')
  engine.setCell(0, 0, 2, '=MAX(A1:A200000)')
  expect(engine.getValue(0, 0, 1)).toBe(-4)
  expect(engine.getValue(0, 0, 2)).toBe(199995)
})

it('recalculates the final cell of a large cross-sheet range and its downstream formula', () => {
  const model = jsonToWorkbook({ sheets: [
    { name: 'Results', rows: [['Result']] },
    { name: 'Source', rows: [[0]] },
  ] })
  const engine = new BuiltinFormulaEngine()
  engine.setSheets(model)
  engine.setCell(0, 0, 0, '=SUM(Source!B1:B100001)')
  engine.setCell(0, 0, 1, '=A1*2')
  const dirty = engine.setCell(1, 100000, 1, 7)
  expect(engine.getValue(0, 0, 0)).toBe(7)
  expect(engine.getValue(0, 0, 1)).toBe(14)
  expect(dirty).toContainEqual({ sheet: 0, row: 0, col: 1, value: 14 })
  engine.setCell(1, 100000, 1, null)
  expect(engine.getValue(0, 0, 1)).toBe(0)
  engine.setCell(0, 0, 0, '=42')
  expect(engine.setCell(1, 100000, 1, 9)).toEqual([])
  expect(engine.getValue(0, 0, 1)).toBe(84)
})
