import type { MergeRange } from './types'

export function colLettersToIndex(letters: string): number {
  let n = 0
  for (let i = 0; i < letters.length; i++) n = n * 26 + letters.charCodeAt(i) - 64
  return n - 1
}

export function cellRef(a1: string): { row: number; col: number } | null {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(a1.trim())
  if (!m) return null
  const row = Number(m[2]) - 1
  const col = colLettersToIndex(m[1].toUpperCase())
  return row >= 0 && row < 1048576 && col >= 0 && col < 16384 ? { row, col } : null
}

export function parseA1Range(range: string): MergeRange | null {
  const parts = range.split(':')
  if (parts.length > 2) return null
  const a = cellRef(parts[0])
  const b = parts[1] === undefined ? a : cellRef(parts[1])
  if (!a || !b) return null
  return {
    top: Math.min(a.row, b.row), bottom: Math.max(a.row, b.row),
    left: Math.min(a.col, b.col), right: Math.max(a.col, b.col),
  }
}

export function parseListReference(value: string): { sheetName?: string; range: MergeRange } | null {
  const ref = value.trim().replace(/^=\s*/, '')
  const qualified = /^(?:'((?:[^']|'')+)'|([^'!]+))!([^!]+)$/.exec(ref)
  const sheetName = qualified?.[1]?.replace(/''/g, "'") ?? qualified?.[2]
  if (sheetName?.includes('[')) return null
  const range = parseA1Range(qualified?.[3] ?? ref)
  return range ? { sheetName, range } : null
}
