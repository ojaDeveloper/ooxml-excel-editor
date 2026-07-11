<script setup lang="ts">
/**
 * WPS 式选项卡 Ribbon 面板(1:1 复刻 WPS 排版):
 *  - 顶部 tab 条(板块名)+ 右侧齿轮。
 *  - 下方**分组面板**:每个命名组一块(剪贴板/字体/对齐/数字/样式/单元格/编辑…),
 *    组名在底部居中,组间竖分隔;组内工具按 size 混排 —— large = 图标在上文字在下的大按钮,
 *    small = 小图标按钮(连续的 small 自动排成两行)。带 items 的项点开下拉菜单。
 */
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import type { ResolvedToolbarItem } from './toolbar-types'
import type { ResolvedRibbonGroup, ToolSection } from './ribbon-types'
import { segmentGroupItems } from './ribbon-types'
import { TOOLBAR_ICONS, svgWrap } from './toolbar-icons'
import ToolbarMenu from './ToolbarMenu.vue'

const props = defineProps<{
  sections: ToolSection[]
  activeSectionId: string
  groups: ResolvedRibbonGroup[]
  showSettings?: boolean
}>()
const emit = defineEmits<{
  (e: 'update:activeSectionId', id: string): void
  (e: 'open-settings'): void
}>()

const openId = ref<string | null>(null)
const rootEl = ref<HTMLElement | null>(null)

const segGroups = computed(() => props.groups.map((g) => ({ id: g.id, name: g.name, segs: segmentGroupItems(g.items) })))

function iconHtml(it: ResolvedToolbarItem): string | null {
  return it.iconSvg ? svgWrap(it.iconSvg) : null
}
function onBtn(it: ResolvedToolbarItem) {
  if (it.disabled) return
  if (it.items?.length) openId.value = openId.value === it.id ? null : it.id
  else { it.onClick?.(); openId.value = null }
}
function onPick(it: ResolvedToolbarItem) { it.onClick?.(); if (!it.keepOpen) openId.value = null }
function onDocPointer(e: MouseEvent) {
  if (rootEl.value && !rootEl.value.contains(e.target as Node)) openId.value = null
}
onMounted(() => document.addEventListener('mousedown', onDocPointer))
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocPointer))
</script>

<template>
  <div class="ribbon" ref="rootEl">
    <div class="ribbon-tabs" role="tablist">
      <button
        v-for="s in sections"
        :key="s.id"
        class="ribbon-tab"
        :class="{ active: s.id === activeSectionId }"
        role="tab"
        :aria-selected="s.id === activeSectionId"
        @click="emit('update:activeSectionId', s.id)"
      >
        {{ s.name }}
      </button>
      <span class="ribbon-tabs-spacer" />
      <button v-if="showSettings" class="ribbon-gear" title="设置(工具板块 / 常规 / 视图)" @click="emit('open-settings')">
        <span class="ic" v-html="svgWrap(TOOLBAR_ICONS.settings)" /><span class="lbl">设置</span>
      </button>
    </div>

    <div class="ribbon-panel">
      <template v-for="(g, gi) in segGroups" :key="g.id">
        <div v-if="gi > 0" class="rb-sep" />
        <div class="rb-group">
          <div class="rb-group-body">
            <template v-for="(seg, si) in g.segs" :key="si">
              <!-- 大按钮 -->
              <div v-if="seg.kind === 'large'" class="rb-dd">
                <button
                  class="rb-btn rb-large"
                  :class="{ active: seg.item.active, open: openId === seg.item.id }"
                  :disabled="seg.item.disabled"
                  :title="seg.item.title || seg.item.label"
                  @click="onBtn(seg.item)"
                >
                  <span v-if="iconHtml(seg.item)" class="ic-lg" v-html="iconHtml(seg.item)" />
                  <span class="lb">{{ seg.item.label }}<span v-if="seg.item.items" class="caret-inline">▾</span></span>
                </button>
                <ToolbarMenu v-if="seg.item.items && openId === seg.item.id" :items="seg.item.items" @pick="onPick" />
              </div>
              <!-- 一串小按钮:按 rowbreak 显式分行(WPS 两行) -->
              <div v-else class="rb-smalls">
                <div v-for="(row, ri) in seg.rows" :key="ri" class="rb-row">
                  <template v-for="it in row" :key="it.id">
                    <span v-if="it.type === 'separator'" class="rb-vsep" />
                    <div v-else class="rb-dd">
                      <button
                        class="rb-btn rb-small"
                        :class="{ active: it.active, open: openId === it.id, combo: !!it.items && !!it.label }"
                        :disabled="it.disabled"
                        :title="it.title || it.label || it.id"
                        @click="onBtn(it)"
                      >
                        <span v-if="iconHtml(it)" class="ic-sm" v-html="iconHtml(it)" />
                        <span v-if="(it.items || it.showLabel) && it.label" class="lb-sm">{{ it.label }}</span>
                        <span v-if="it.items" class="caret" v-html="svgWrap(TOOLBAR_ICONS.caret)" />
                      </button>
                      <ToolbarMenu v-if="it.items && openId === it.id" :items="it.items" @pick="onPick" />
                    </div>
                  </template>
                </div>
              </div>
            </template>
          </div>
          <div v-if="g.name" class="rb-group-name">{{ g.name }}</div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.ribbon { display: flex; flex-direction: column; flex: 0 0 auto; background: #fff; }
.ribbon-tabs {
  display: flex; align-items: stretch; height: 32px; padding: 0 8px; gap: 2px;
  background: #f7f8fa; border-bottom: 1px solid #e7e9ec;
}
.ribbon-tab {
  display: inline-flex; align-items: center; padding: 0 16px; border: none;
  border-bottom: 2px solid transparent; background: none; cursor: pointer;
  font-size: 13px; color: #555; white-space: nowrap;
}
.ribbon-tab:hover { color: #217346; }
.ribbon-tab.active { color: #217346; border-bottom-color: #217346; font-weight: 600; }
.ribbon-tabs-spacer { flex: 1 1 auto; }
.ribbon-gear { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; margin-right: 4px; border: 1px solid #d0d5dd; border-radius: 6px; background: #fff; cursor: pointer; color: #475467; font-size: 12px; }
.ribbon-gear:hover { color: #217346; border-color: #217346; background: #f2faf5; }
.ribbon-gear .ic { display: inline-flex; }
.ribbon-gear .lbl { line-height: 1; }

/* —— 分组面板 —— */
.ribbon-panel {
  display: flex; align-items: stretch; height: 78px; padding: 3px 4px 0;
  background: #fff; border-bottom: 1px solid #e2e4e7;
  /* 注意:不能用 overflow-x:auto —— 会把 overflow-y 也算成 auto,导致下拉菜单被面板裁掉/内部滚动。
     故用 visible,让菜单透出到网格上方。组太多的横向溢出属少见,后续需要再做折叠。 */
  overflow: visible;
}
.rb-sep { width: 1px; align-self: center; height: 58px; margin: 0 4px; background: #edeef0; flex: 0 0 auto; }
.rb-group { display: flex; flex-direction: column; flex: 0 0 auto; padding: 0 2px; }
.rb-group-body { flex: 1 1 auto; display: flex; align-items: center; gap: 3px; padding: 2px 2px 0; }
.rb-group-name { flex: 0 0 auto; text-align: center; font-size: 11px; color: #9aa0a6; line-height: 16px; padding-bottom: 1px; }

.rb-dd { position: relative; display: inline-flex; }

.rb-btn {
  display: inline-flex; align-items: center; border: 1px solid transparent; border-radius: 5px;
  background: none; cursor: pointer; color: #3c3c3c; white-space: nowrap; font: inherit;
}
.rb-btn:hover:not(:disabled) { background: #eef3ef; border-color: #dfe6e1; }
.rb-btn:disabled { color: #c0c3c7; cursor: default; }
.rb-btn.active { background: #e2efe6; color: #217346; border-color: #bcd9c6; }
.rb-btn.open { background: #e9ece9; }

/* 大按钮:图标在上,文字在下 */
.rb-large { flex-direction: column; justify-content: center; gap: 2px; min-width: 46px; height: 58px; padding: 4px 6px; }
.rb-large .ic-lg { display: inline-flex; }
.rb-large .ic-lg :deep(svg) { width: 22px; height: 22px; }
.rb-large .lb { font-size: 12px; line-height: 1.1; display: inline-flex; align-items: center; gap: 1px; }
.rb-large .caret-inline { font-size: 9px; opacity: .6; }

/* 小按钮容器:显式两行(每行一个 rb-row,水平排列) */
.rb-smalls { display: flex; flex-direction: column; justify-content: center; height: 58px; gap: 2px; }
.rb-row { display: flex; align-items: center; gap: 2px; }
.rb-small { height: 26px; padding: 0 5px; gap: 3px; }
.rb-small .ic-sm { display: inline-flex; }
.rb-small .ic-sm :deep(svg) { width: 16px; height: 16px; }
.rb-small .lb-sm { font-size: 12px; }
.rb-small.combo { min-width: 58px; justify-content: space-between; border: 1px solid #dfe1e4; background: #fff; }
.rb-small .caret { display: inline-flex; opacity: .55; margin-left: -1px; }
.rb-small .caret :deep(svg) { width: 11px; height: 11px; }
.rb-vsep { width: 1px; align-self: center; height: 22px; margin: 0 2px; background: #edeef0; }
</style>
