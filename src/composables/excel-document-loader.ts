import type { TransformModelFn, WorkbookModel } from '../core/model/types'
import { loadArrayBuffer, type ExcelSource } from '../core/loader'
import { detectFormat, finalizeImages, friendlyError, revokeImages } from '../core/finalize'
import type { ParseProgress, ProgressFn } from '../core/progress'
import { applyStyleTemplate } from '../core/template/style-overlay'
import { parseInWorker } from './worker-client'

export interface DocumentState {
  loading: boolean
  error: string | null
  workbook: WorkbookModel | null
  progress: ParseProgress | null
  sourceBuffer: ArrayBuffer | null
}

export const emptyDocument: DocumentState = {
  loading: false, error: null, workbook: null, progress: null, sourceBuffer: null,
}

export function createExcelDocumentLoader(publish: (state: DocumentState) => void) {
  let state = emptyDocument
  let generation = 0
  function update(patch: Partial<DocumentState>) {
    const previous = state.workbook
    state = { ...state, ...patch }
    if (previous && previous !== state.workbook) revokeImages(previous)
    publish(state)
  }

  async function run(
    prepare: (current: () => boolean, progress: ProgressFn) => Promise<{ model: WorkbookModel; bytes?: ArrayBuffer } | undefined>,
    transform?: TransformModelFn,
  ) {
    const request = ++generation
    const current = () => request === generation
    update({ ...emptyDocument, loading: true, progress: { stage: 'read', ratio: 0 } })
    try {
      const result = await prepare(current, progress => { if (current()) update({ progress }) })
      if (!result || !current()) return
      const model = transform?.(result.model) ?? result.model
      if (!current()) return
      finalizeImages(model)
      update({ ...emptyDocument, workbook: model, sourceBuffer: result.bytes?.slice(0) ?? null })
    } catch (e: unknown) {
      if (!current()) return
      const msg = (e as Error)?.message
      update({ ...emptyDocument, error: msg && /预览器|损坏|加密|为空|ZIP/.test(msg) ? msg : friendlyError(e) })
      console.error('[ooxml-preview] 解析失败:', e)
    }
  }

  function validateFormat(buffer: ArrayBuffer, template = false) {
    const name = template ? '模板文件' : '文件'
    const fmt = detectFormat(buffer)
    if (fmt === 'xls') throw new Error(name + '是旧版 .xls(BIFF) 或加密文件，本预览器只支持 .xlsx/.xlsm。')
    if (fmt === 'not-zip') throw new Error(name + '不是有效的 .xlsx(非 ZIP 包)。')
    if (fmt === 'empty') throw new Error(name + '为空。')
  }

  function load(src: ExcelSource, transform?: TransformModelFn) {
    return run(async (current, progress) => {
      const bytes = await loadArrayBuffer(src, (loaded, total) =>
        progress({ stage: 'read', ratio: total ? loaded / total : undefined }))
      if (!current()) return
      validateFormat(bytes)
      return { model: await parseInWorker(bytes, progress), bytes }
    }, transform)
  }

  function loadTemplate(model: WorkbookModel, src: ExcelSource, transform?: TransformModelFn) {
    return run(async (current, progress) => {
      try {
        const bytes = await loadArrayBuffer(src)
        if (!current()) return
        validateFormat(bytes, true)
        const template = await parseInWorker(bytes, progress)
        if (current()) return { model: applyStyleTemplate(model, template) }
      } catch (e) {
        if (!current()) return
        console.error('[ooxml-excel-editor] 模板加载失败,降级为纯 JSON 渲染:', e)
        return { model }
      }
    }, transform)
  }

  function loadModel(model: WorkbookModel, transform?: TransformModelFn) {
    const request = ++generation
    const next = transform?.(model) ?? model
    if (request === generation) update({ ...emptyDocument, workbook: next })
  }

  function disposeDocument() {
    ++generation
    if (state.workbook) revokeImages(state.workbook)
    state = emptyDocument
  }

  return { load, loadModel, loadTemplate, disposeDocument }
}
