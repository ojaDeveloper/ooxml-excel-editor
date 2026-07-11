<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { formatBytes } from '@/core/model/size-estimate'

defineProps<{
  fileName?: string
  /** 文档是否有未保存修改(WPS 式:标题前加 `*`) */
  modified?: boolean
  /** 模板名(运行时或 prop 给出);非空时拼接到标题尾部 ` · 模板: <name>` */
  templateName?: string
  sheetCount: number
  zoom: number
  /** 源文件大小(字节;精确)。null=无源文件(如 JSON 数据源) */
  fileSize?: number | null
  /** 模型数据体积估算(字节;确定性,非真实堆) */
  dataBytes?: number | null
  /** JS 堆增量(字节;仅 Chromium performance.memory,整页、粗) */
  heapBytes?: number | null
}>()
const emit = defineEmits<{
  (e: 'update:zoom', value: number): void
  (e: 'export-image'): void
  (e: 'export-pdf'): void
  (e: 'export-pdf-vector'): void
  (e: 'export-xlsx'): void
  (e: 'export-csv'): void
  (e: 'export-json'): void
  (e: 'print'): void
  (e: 'open-settings'): void
}>()

const STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2]

function setZoom(z: number) {
  emit('update:zoom', Math.min(3, Math.max(0.3, z)))
}

// 导出下拉
const menuOpen = ref(false)
function toggleMenu() {
  menuOpen.value = !menuOpen.value
}
type MenuAction = 'export-image' | 'export-pdf' | 'export-pdf-vector' | 'export-xlsx' | 'export-csv' | 'export-json' | 'print' | 'open-settings'
function pick(action: MenuAction) {
  menuOpen.value = false
  if (action === 'export-image') emit('export-image')
  else if (action === 'export-pdf') emit('export-pdf')
  else if (action === 'export-pdf-vector') emit('export-pdf-vector')
  else if (action === 'export-xlsx') emit('export-xlsx')
  else if (action === 'export-csv') emit('export-csv')
  else if (action === 'export-json') emit('export-json')
  else if (action === 'print') emit('print')
  else emit('open-settings')
}
function onDocClick(e: MouseEvent) {
  if (!(e.target as HTMLElement)?.closest('.export-wrap')) menuOpen.value = false
}
if (typeof document !== 'undefined') document.addEventListener('click', onDocClick)
onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('click', onDocClick)
})
</script>

<template>
  <div class="toolbar">
    <span class="file" :title="(modified ? '* 已修改(未保存) · ' : '') + (fileName || '未命名工作簿') + (templateName ? ' · 模板: ' + templateName : '')">
      <span v-if="modified" class="modified" title="已修改(未保存)">*</span>{{ fileName || '未命名工作簿' }}<span v-if="templateName" class="tpl"> · 模板: {{ templateName }}</span>
    </span>
    <span class="meta">
      {{ sheetCount }} 个工作表<template v-if="fileSize != null"> · 源文件 {{ formatBytes(fileSize) }}</template><template v-if="dataBytes != null"> · <span title="模型数据体积估算(确定性;非真实 JS 堆,实际堆约 1.5~3x)">数据约 {{ formatBytes(dataBytes) }}</span></template><template v-if="heapBytes != null"> · <span title="JS 堆增量(performance.memory;仅 Chromium、整页口径、被安全分桶粗化)">堆约 {{ formatBytes(heapBytes) }}<span class="rough">粗略</span></span></template>
    </span>
    <div class="spacer" />

    <div class="export-wrap">
      <button class="export-btn" @click.stop="toggleMenu" title="导出 / 打印">
        导出 <span class="caret">▾</span>
      </button>
      <div v-if="menuOpen" class="menu">
        <button @click="pick('export-xlsx')">导出为 Excel (.xlsx)</button>
        <button @click="pick('export-csv')">导出为 CSV (.csv)</button>
        <button @click="pick('export-json')">导出为 JSON (.json)</button>
        <div class="sep" />
        <button @click="pick('export-image')">导出为图片 (PNG)</button>
        <button @click="pick('export-pdf')">导出为 PDF (位图)</button>
        <button @click="pick('export-pdf-vector')">导出为 PDF (矢量·文字可选)</button>
        <button @click="pick('print')">打印…</button>
        <div class="sep" />
        <button @click="pick('open-settings')">导出设置…</button>
      </div>
    </div>

    <div class="zoom">
      <button @click="setZoom(zoom - 0.1)" title="缩小">−</button>
      <select :value="zoom" @change="setZoom(parseFloat(($event.target as HTMLSelectElement).value))">
        <option v-for="s in STEPS" :key="s" :value="s">{{ Math.round(s * 100) }}%</option>
        <option v-if="!STEPS.includes(zoom)" :value="zoom">{{ Math.round(zoom * 100) }}%</option>
      </select>
      <button @click="setZoom(zoom + 0.1)" title="放大">+</button>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 36px;
  padding: 0 12px;
  background: #fbfbfb;
  border-bottom: 1px solid #e2e4e7;
  font-size: 13px;
  color: #444;
  flex: 0 0 auto;
}
.file .modified {
  color: #e8453c;
  font-weight: 700;
  margin-right: 2px;
}
.file {
  font-weight: 600;
  max-width: 460px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.file .tpl {
  font-weight: 400;
  color: #6b7280;
  font-size: 12px;
  margin-left: 4px;
  white-space: nowrap;
}
.meta { color: #888; }
.meta .rough { font-size: 10px; color: #b0b4ba; margin-left: 2px; vertical-align: 1px; }
.spacer { flex: 1; }

.export-wrap { position: relative; }
.export-btn {
  height: 24px;
  padding: 0 10px;
  border: 1px solid #d0d3d6;
  background: #fff;
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
  color: #444;
  display: flex;
  align-items: center;
  gap: 4px;
}
.export-btn:hover { background: #f0f2f4; }
.export-btn .caret { font-size: 10px; color: #888; }
.menu {
  position: absolute;
  right: 0;
  top: 28px;
  z-index: 20;
  min-width: 160px;
  background: #fff;
  border: 1px solid #d8dbde;
  border-radius: 6px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
  padding: 4px;
  display: flex;
  flex-direction: column;
}
.menu button {
  text-align: left;
  padding: 7px 10px;
  border: none;
  background: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
  color: #333;
  white-space: nowrap;
}
.menu button:hover { background: #f0f4ff; }
.menu .sep { height: 1px; background: #eef0f2; margin: 4px 2px; }

.zoom { display: flex; align-items: center; gap: 4px; }
.zoom button {
  width: 24px;
  height: 24px;
  border: 1px solid #d0d3d6;
  background: #fff;
  border-radius: 4px;
  cursor: pointer;
  font-size: 15px;
  line-height: 1;
}
.zoom button:hover { background: #f0f2f4; }
.zoom select {
  height: 24px;
  border: 1px solid #d0d3d6;
  border-radius: 4px;
  background: #fff;
}
</style>
