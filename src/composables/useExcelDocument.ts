import { computed, shallowRef } from 'vue'
import { createExcelDocumentLoader, emptyDocument } from './excel-document-loader'

export function useExcelDocument() {
  const state = shallowRef(emptyDocument)
  return {
    loading: computed(() => state.value.loading),
    error: computed(() => state.value.error),
    workbook: computed(() => state.value.workbook),
    progress: computed(() => state.value.progress),
    sourceBuffer: computed(() => state.value.sourceBuffer),
    ...createExcelDocumentLoader(next => { state.value = next }),
  }
}
