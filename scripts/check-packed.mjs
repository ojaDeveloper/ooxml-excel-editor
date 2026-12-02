import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'

const inputs = process.argv.slice(2)
const coreOnly = inputs.includes('--core-only')
const auditProduction = inputs.includes('--audit-production')
const suppliedArchive = inputs.find(arg => !arg.startsWith('--'))
const npmCli = process.env.npm_execpath
if (!npmCli) throw new Error('Run through npm run test:package so the active npm CLI is available.')

function run(executable, args, { cwd, capture = false } = {}) {
  const result = spawnSync(executable, args, {
    cwd, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${args[0]} failed (exit ${result.status})`)
  return result.stdout
}
const npm = (args, options) => run(process.execPath, [npmCli, ...args], options)
const results = resolve('test-results')
mkdirSync(results, { recursive: true })
const work = mkdtempSync(join(results, 'package-smoke-'))
const archive = suppliedArchive ? resolve(suppliedArchive) : join(work,
  JSON.parse(npm(['pack', '--json', '--pack-destination', work], { capture: true }))[0].filename)
console.log('Testing packed archive:', archive)

function consumer(name, peers) {
  const cwd = join(work, name)
  mkdirSync(cwd)
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: `package-smoke-${name}`, private: true, type: 'module' }))
  npm(['install', '--ignore-scripts', '--no-audit', '--no-fund', archive, ...peers], { cwd })
  return cwd
}
function checkRuntime(cwd, source) {
  const script = join(cwd, 'run.mjs')
  writeFileSync(script, source)
  run(process.execPath, [script], { cwd })
}
function checkTypes(cwd, source, resolution = 'bundler') {
  const input = join(cwd, 'types.mts')
  const module = resolution === 'node16' || resolution === 'nodenext' ? resolution : 'esnext'
  writeFileSync(input, source)
  run(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--strict', '--skipLibCheck',
    '--noEmit', '--module', module, '--moduleResolution', resolution, input], { cwd })
}

const nodeConsumer = consumer('node', [])
checkRuntime(nodeConsumer, `
import assert from 'node:assert/strict'
import { jsonToWorkbook, openWorkbook, getCellValue, workbookToXlsxBytes } from 'ooxml-excel-editor/core'
const original = jsonToWorkbook([['packed', 17]])
const bytes = await workbookToXlsxBytes(original)
const reopened = await openWorkbook(bytes)
assert.equal(getCellValue(reopened.sheets[0], 0, 0), 'packed')
assert.equal(getCellValue(reopened.sheets[0], 0, 1), 17)
console.log('Node packed XLSX round-trip passed:', process.version)
`)

if (auditProduction) {
  const audit = spawnSync(process.execPath, [npmCli, 'audit', '--omit=dev', '--json', '--audit-level=moderate'], {
    cwd: nodeConsumer, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  })
  if (audit.error) throw audit.error
  writeFileSync(join(work, 'consumer-production-audit.json'), audit.stdout)
  const inventory = ['exceljs', 'hyperformula', 'jspdf', 'dompurify', 'html2canvas', 'canvg'].map(name => {
    const filename = resolve('node_modules', name, 'package.json')
    const { version } = JSON.parse(readFileSync(filename, 'utf8'))
    return { name, version }
  })
  writeFileSync(join(work, 'bundle-dependency-inventory.json'), JSON.stringify(inventory, null, 2) + '\n')
  if (audit.status !== 0) throw new Error(`Packed production audit failed; see ${work}`)
  console.log('Packed production audit passed; embedded dependency inventory saved:', work)
}

if (!coreOnly) {
  const modern = consumer('modern', ['vue@3', 'react@18', 'react-dom@18', '@types/react@18', '@types/react-dom@18'])
  checkRuntime(modern, `
import assert from 'node:assert/strict'
import { ExcelViewer as VueViewer, openWorkbook } from 'ooxml-excel-editor'
import { ExcelViewer as ReactViewer, openWorkbook as reactOpen } from 'ooxml-excel-editor/react'
assert.ok(VueViewer && ReactViewer)
assert.equal(openWorkbook, reactOpen)
console.log('Vue 3 and React packed exports passed')
`)
  const modernProbe = `
import { ExcelViewer as VueViewer, openWorkbook, type WorkbookModel } from 'ooxml-excel-editor'
import { ExcelViewer as ReactViewer } from 'ooxml-excel-editor/react'
import { workbookToXlsxBytes } from 'ooxml-excel-editor/core'
export { VueViewer, ReactViewer, workbookToXlsxBytes }
export const read: (bytes: Uint8Array) => Promise<WorkbookModel> = openWorkbook
`
  for (const mode of ['bundler', 'node16', 'nodenext']) checkTypes(modern, modernProbe, mode)

  const legacy = consumer('vue26', ['vue@2.6.12', '@vue/composition-api@1.7.2'])
  checkRuntime(legacy, `
import assert from 'node:assert/strict'
import Vue from 'vue'
import ExcelViewer, { openWorkbook } from 'ooxml-excel-editor/vue2'
assert.equal(Vue.version, '2.6.12')
assert.ok(ExcelViewer)
assert.equal(typeof openWorkbook, 'function')
console.log('Vue 2.6.12 packed exports passed')
`)
  const legacyProbe = `
import Vue from 'vue'
import ExcelViewer, { openWorkbook, type WorkbookModel } from 'ooxml-excel-editor/vue2'
export const App = Vue.extend({ components: { ExcelViewer } })
export const read: (bytes: ArrayBuffer) => Promise<WorkbookModel> = openWorkbook
export const model = (viewer: InstanceType<typeof ExcelViewer>): WorkbookModel | null => viewer.getWorkbook()
`
  checkTypes(legacy, legacyProbe)
  checkTypes(legacy, legacyProbe, 'node')
  for (const mode of ['node16', 'nodenext']) checkTypes(legacy, `
import ExcelViewer, { openWorkbook, type WorkbookModel } from 'ooxml-excel-editor/vue2'
export { ExcelViewer }
export const read: (bytes: ArrayBuffer) => Promise<WorkbookModel> = openWorkbook
`, mode)
}
