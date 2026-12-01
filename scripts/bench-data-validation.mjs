import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, sep, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ExcelJS from 'exceljs'
import { chromium } from '@playwright/test'

// Run against two library builds with the exact same fixture bytes.
const output = fileURLToPath(new URL('../test-results/data-validation-bench/', import.meta.url))
const sample = join(output, 'large-validation.xlsx')
const area = 'C3:F150002'
const expectedRange = { top: 2, left: 2, bottom: 150001, right: 5 }

function summary(sheet) {
  const rules = sheet.dataValidationRules ?? []
  return {
    rules: rules.length,
    cells: sheet.cells.size,
    first: rules[0]?.range,
    last: rules.at(-1)?.range,
    options: rules[0]?.options,
    error: rules[0]?.error,
  }
}

function checkCompact(result) {
  assert.equal(result.rules, 1)
  assert.equal(result.cells, 36)
  assert.deepEqual(result.first, expectedRange)
  assert.deepEqual(result.options, ['Yes', 'No'])
  assert.equal(result.error, 'Choose Yes or No')
}

if (process.argv[2] === '--node') {
  const { openWorkbook, workbookToXlsxBytes } = await import(pathToFileURL(join(process.argv[3], 'core.js')).href)
  const bytes = await readFile(sample)
  global.gc()
  const before = process.memoryUsage().heapUsed
  const start = performance.now()
  const book = await openWorkbook(bytes)
  const ms = performance.now() - start
  global.gc()
  const result = { ms, heapBytes: process.memoryUsage().heapUsed - before, peakRssKiB: process.resourceUsage().maxRSS, ...summary(book.sheets[0]) }
  if (process.argv[4] === '--roundtrip') {
    checkCompact(result)
    const sourceBuffer = Uint8Array.from(bytes).buffer
    for (const fidelity of ['overlay', 'rebuild']) {
      const exported = await workbookToXlsxBytes(book, { fidelity, sourceBuffer })
      checkCompact(summary((await openWorkbook(exported)).sheets[0]))
    }
    result.roundtrip = true
  }
  process.stdout.write(JSON.stringify(result))
} else {
  const [name, distArg = 'dist', mode] = process.argv.slice(2)
  assert.match(name ?? '', /^[a-z0-9-]+$/i, 'Usage: node scripts/bench-data-validation.mjs NAME DIST [--roundtrip]')
  const dist = resolve(distArg)
  await mkdir(output, { recursive: true })
  if (name === 'before') {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Validation')
    for (let row = 1; row <= 35; row++) sheet.getCell(row, 1).value = row
    sheet.getCell('C3').value = 'Yes'
    sheet.dataValidations.add(area, {
      type: 'list', formulae: ['"Yes,No"'], allowBlank: true,
      showErrorMessage: true, errorStyle: 'stop', error: 'Choose Yes or No',
    })
    await workbook.xlsx.writeFile(sample)
  }
  const bytes = await readFile(sample)
  const benchmark = { sampleBytes: bytes.byteLength, area, node: [], chromium: [] }
  const server = createServer(async (req, res) => {
    try {
      if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html>'); return }
      if (req.url === '/sample.xlsx') { res.end(bytes); return }
      const file = resolve(dist, '.' + req.url)
      if (!file.startsWith(dist + sep) || !file.endsWith('.js')) { res.writeHead(404).end(); return }
      res.setHeader('Content-Type', 'application/javascript')
      res.end(await readFile(file))
    } catch { res.writeHead(404).end() }
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  let browser
  try {
    const url = `http://127.0.0.1:${server.address().port}`
    browser = await chromium.launch({ args: ['--js-flags=--max-old-space-size=512'] })
    for (let i = 0; i < 3; i++) {
      const child = execFileSync(process.execPath, [
        '--expose-gc', '--max-old-space-size=512', fileURLToPath(import.meta.url), '--node', dist, mode ?? '',
      ], { encoding: 'utf8', timeout: 30_000, maxBuffer: 512_000 })
      benchmark.node.push(JSON.parse(child))
      const page = await browser.newPage()
      try {
        await page.goto(url)
        const cdp = await page.context().newCDPSession(page)
        await page.evaluate(async () => {
          window.core = await import('/core.js')
          window.fixture = await (await fetch('/sample.xlsx')).arrayBuffer()
        })
        await cdp.send('HeapProfiler.collectGarbage')
        const before = (await cdp.send('Runtime.getHeapUsage')).usedSize
        const result = await page.evaluate(async () => {
          const start = performance.now()
          window.book = await window.core.openWorkbook(window.fixture)
          const ms = performance.now() - start
          const sheet = window.book.sheets[0]
          const rules = sheet.dataValidationRules ?? []
          return { ms, rules: rules.length, cells: sheet.cells.size, first: rules[0]?.range, last: rules.at(-1)?.range, options: rules[0]?.options, error: rules[0]?.error }
        })
        await cdp.send('HeapProfiler.collectGarbage')
        result.heapBytes = (await cdp.send('Runtime.getHeapUsage')).usedSize - before
        if (mode === '--roundtrip') {
          checkCompact(result)
          const after = await page.evaluate(async () => {
            const exported = await window.core.workbookToXlsxBytes(window.book, { fidelity: 'overlay', sourceBuffer: window.fixture })
            const sheet = (await window.core.openWorkbook(exported)).sheets[0]
            const rules = sheet.dataValidationRules ?? []
            return { rules: rules.length, cells: sheet.cells.size, first: rules[0]?.range, options: rules[0]?.options, error: rules[0]?.error }
          })
          checkCompact(after)
          result.roundtrip = true
        }
        benchmark.chromium.push(result)
      } finally { await page.close() }
      console.log(`Run ${i + 1}: Node ${benchmark.node.at(-1).ms.toFixed(1)} ms / Chromium ${benchmark.chromium.at(-1).ms.toFixed(1)} ms`)
    }
  } finally {
    await browser?.close()
    server.close()
  }
  const report = join(output, `${name}.json`)
  await writeFile(report, JSON.stringify(benchmark, null, 2) + '\n')
  console.log(report)
}
