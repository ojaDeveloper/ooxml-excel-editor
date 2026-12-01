import type ExcelJS from 'exceljs'
import { XMLParser } from 'fast-xml-parser'
import { parseA1Range } from './exceljs-adapter'
import { parseRels, toArray, type RawPackage } from './raw-xml'

export const DATA_VALIDATION_READ_OPTIONS = { ignoreNodes: ['dataValidations'] }

const parser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  stopNodes: ['*.sheetData'],
})

const ADDRESSES = /^\$?[A-Z]{1,3}\$?[1-9]\d{0,6}(?::\$?[A-Z]{1,3}\$?[1-9]\d{0,6})?$/i
const ONE_DAY = 86_400_000
const EXCEL_EPOCH = Date.UTC(1899, 11, 30)

function textOf(node: unknown): string | undefined {
  if (typeof node === 'string') return node
  if (node && typeof node === 'object' && '#text' in node && typeof node['#text'] === 'string') return node['#text']
  return undefined
}

function formulaOperand(type: string, formula: string): string | number | Date {
  if (type === 'whole' || type === 'textLength') return Number.parseInt(formula, 10)
  if (type === 'decimal') return Number.parseFloat(formula)
  if (type === 'date') {
    const date = new Date(Math.round(EXCEL_EPOCH + Number.parseFloat(formula) * ONE_DAY))
    return Number.isFinite(date.getTime()) ? date : formula
  }
  return formula
}

function parseValidation(node: Record<string, unknown>) {
  const type = textOf(node['@_type']) || 'any'
  const formulae = [textOf(node.formula1), textOf(node.formula2)]
    .filter((formula): formula is string => formula !== undefined)
    .map(formula => formulaOperand(type, formula))
  const flag = (key: string) => {
    const raw = textOf(node[`@_${key}`])
    return raw === undefined ? undefined : raw === '1' || raw === 'true'
  }
  const attr = (key: string) => textOf(node[`@_${key}`])
  return {
    type,
    formulae,
    operator: formulae.length && type !== 'any' && type !== 'list' && type !== 'custom'
      ? attr('operator') ?? 'between' : undefined,
    allowBlank: flag('allowBlank'),
    showErrorMessage: flag('showErrorMessage'),
    errorStyle: attr('errorStyle'),
    errorTitle: attr('errorTitle'),
    error: attr('error'),
    showInputMessage: flag('showInputMessage'),
    promptTitle: attr('promptTitle'),
    prompt: attr('prompt'),
  }
}

/** Restore the nodes skipped by ExcelJS without expanding an sqref into cell addresses. */
export function loadCompactDataValidations(pkg: RawPackage, workbook: ExcelJS.Workbook): void {
  const book = pkg.parse('xl/workbook.xml')?.workbook
  const rels = parseRels(pkg, 'xl/workbook.xml')
  for (const sheet of toArray(book?.sheets?.sheet)) {
    const path = rels[sheet['@_id']]
    const ws = workbook.getWorksheet(Number(sheet['@_sheetId']))
    if (!path || !ws) continue
    const xml = pkg.text(path)
    if (!xml?.includes('dataValidations')) continue
    const entries = toArray<Record<string, unknown>>(parser.parse(xml)?.worksheet?.dataValidations?.dataValidation)
    const validations = (ws as ExcelJS.Worksheet & {
      dataValidations: { model: Record<string, ReturnType<typeof parseValidation>> }
    }).dataValidations
    const model = Object.create(null) as typeof validations.model
    for (const entry of entries) {
      const sqref = textOf(entry['@_sqref'])
      if (!sqref) continue
      const rule = parseValidation(entry)
      for (const ref of sqref.trim().split(/\s+/)) {
        if (!ADDRESSES.test(ref)) continue
        const address = ref.replace(/\$/g, '').toUpperCase()
        const range = parseA1Range(address)
        if (!range || range.right >= 16_384 || range.bottom >= 1_048_576) continue
        delete model[address]
        model[address] = rule
      }
    }
    validations.model = model
  }
}
