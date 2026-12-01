import { computed, shallowRef } from '@vue/composition-api'
import { createExcelDocumentLoader, emptyDocument } from '@/composables/excel-document-loader'

export function useExcelDocumentVue2() {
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
