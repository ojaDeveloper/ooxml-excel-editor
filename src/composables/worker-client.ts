/** Use a lazy worker for larger files; keep small reads and unsupported browsers on the normal parser. */
import type { WorkbookModel } from '@/core/model/types'
import type { WorkerMsg } from '@/core/parse.worker'
import type { ProgressFn } from '@/core/progress'
import { parseWorkbook } from '@/core/parser'

const WORKER_MIN_BYTES = 256 * 1024

export async function parseInWorker(buffer: ArrayBuffer, onProgress?: ProgressFn): Promise<WorkbookModel> {
  if (typeof Worker === 'undefined' || buffer.byteLength < WORKER_MIN_BYTES) return parseWorkbook(buffer, onProgress)
  let worker: Worker
  try {
    const { default: WorkbookWorker } = await import('./workbook-worker')
    worker = new WorkbookWorker()
  } catch {
    return parseWorkbook(buffer, onProgress) // 环境不支持 module worker → 主线程
  }
  return new Promise<WorkbookModel>((resolve, reject) => {
    worker.onmessage = (ev: MessageEvent<WorkerMsg>) => {
      const m = ev.data
      if (m.type === 'progress') {
        onProgress?.(m.progress)
        return
      }
      worker.terminate()
      if (m.ok) resolve(m.model)
      else reject(new Error(m.error)) // 文件解析错，照实抛
    }
    const fallback = () => {
      worker.terminate()
      console.warn('[ooxml-preview] worker 不可用，回退主线程解析')
      resolve(parseWorkbook(buffer, onProgress)) // 加载/运行失败 → 主线程兜底
    }
    worker.onerror = fallback
    worker.onmessageerror = fallback
    try { worker.postMessage(buffer) } catch { fallback() } // Keep the original bytes for fallback and overlay export.
  })
}
