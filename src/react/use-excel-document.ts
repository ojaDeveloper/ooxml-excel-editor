import { useEffect, useState } from 'react'
import { createExcelDocumentLoader, emptyDocument, type DocumentState } from '@/composables/excel-document-loader'

export interface ExcelDocument extends DocumentState, Pick<ReturnType<typeof createExcelDocumentLoader>, 'load' | 'loadModel'> {}

export function useExcelDocument() {
  const [state, setState] = useState(emptyDocument)
  const [loader] = useState(() => createExcelDocumentLoader(setState))
  useEffect(() => loader.disposeDocument, [loader])
  return { ...state, ...loader }
}
