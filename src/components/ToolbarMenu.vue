<script setup lang="ts">
/** 工具栏下拉菜单(下拉项 / 溢出"更多"共用)。 */
import { onBeforeUnmount } from 'vue'
import type { ResolvedToolbarItem } from './toolbar-types'
import { svgWrap } from './toolbar-icons'

defineProps<{ items: ResolvedToolbarItem[] }>()
const emit = defineEmits<{ (e: 'pick', it: ResolvedToolbarItem): void }>()

// 悬停预览(如 WPS 冻结项高亮将冻结区域):enter 调 onHover,leave/菜单卸载 调 onHoverEnd
let lastHover: ResolvedToolbarItem | null = null
function onEnter(it: ResolvedToolbarItem) { if (it.disabled) return; lastHover = it; it.onHover?.() }
function onLeave(it: ResolvedToolbarItem) { if (lastHover === it) lastHover = null; it.onHoverEnd?.() }
onBeforeUnmount(() => { lastHover?.onHoverEnd?.(); lastHover = null })
</script>

<template>
  <div class="tb-menu">
    <template v-for="it in items" :key="it.id">
      <div v-if="it.type === 'separator'" class="sep" />
      <input
        v-else-if="it.input"
        class="mi-input"
        :placeholder="it.input.placeholder"
        :value="it.input.value"
        @keydown.enter="(e) => { it.input!.onCommit((e.target as HTMLInputElement).value); emit('pick', it) }"
        @click.stop
      />
      <button
        v-else
        class="mi"
        :class="{ active: it.active }"
        :disabled="it.disabled"
        @click="emit('pick', it)"
        @mouseenter="onEnter(it)"
        @mouseleave="onLeave(it)"
      >
        <span v-if="it.swatch" class="sw" :style="{ background: it.swatch }" />
        <span v-else-if="it.iconSvg" class="ic" v-html="svgWrap(it.iconSvg)" />
        <span v-else-if="it.icon" class="ic-e">{{ it.icon }}</span>
        <span v-if="it.label" class="lb">{{ it.label }}</span>
      </button>
    </template>
  </div>
</template>

<style scoped>
.tb-menu {
  position: absolute;
  top: 30px;
  left: 0;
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
.mi {
  display: flex;
  align-items: center;
  gap: 8px;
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
.mi:hover:not(:disabled) { background: #f0f4ff; }
.mi:disabled { color: #bbb; cursor: default; }
.mi.active { color: #1a73e8; }
.mi .ic { display: inline-flex; width: 16px; }
.mi .ic-e { width: 16px; text-align: center; }
.mi .sw { width: 15px; height: 15px; border-radius: 3px; border: 1px solid rgba(0,0,0,.18); flex: 0 0 auto; }
.sep { height: 1px; background: #eef0f2; margin: 4px 2px; }
.mi-input {
  margin: 3px 6px; height: 26px; padding: 0 8px; border: 1px solid #d0d5dd;
  border-radius: 4px; font: inherit; font-size: 13px; outline: none;
}
.mi-input:focus { border-color: #217346; }
</style>
