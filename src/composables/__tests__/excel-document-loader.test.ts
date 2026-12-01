import { expect, it, vi } from 'vitest'
import { createExcelDocumentLoader, emptyDocument } from '../excel-document-loader'
import { jsonToWorkbook } from '../../core/loader-json'

vi.mock('../worker-client', () => ({ parseInWorker: vi.fn() }))

it('an obsolete file cannot publish progress, an error, or clear a newer model', async () => {
  const publish = vi.fn()
  const loader = createExcelDocumentLoader(publish)
  let finish!: (response: Response) => void
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { finish = resolve })))
  try {
    const pending = loader.load('/old.xlsx')
    const model = jsonToWorkbook([['New']])
    loader.loadModel(model)
    expect(publish).toHaveBeenLastCalledWith({ ...emptyDocument, workbook: model })
    const updates = publish.mock.calls.length
    finish(new Response(null, { status: 500 }))
    await pending
    expect(publish).toHaveBeenCalledTimes(updates)
  } finally {
    vi.unstubAllGlobals()
  }
})
