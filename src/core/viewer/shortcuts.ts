/**
 * 键盘快捷键清单(单一真相源)。1.16.0
 * 与 `ViewerController.onKeyDown` 实际绑定一一对应;设置面板「快捷键」页据此渲染。
 * 新增/改快捷键时,改 onKeyDown 的同时更新此表(二者是同一份约定的文档面)。
 */
export interface ShortcutItem {
  /** 组合键分段(渲染成 <kbd>);多形态用 ' / ' 连接的整体作一条。 */
  keys: string
  /** 作用说明。 */
  desc: string
  /** 是否仅编辑模式(editable)下可用。 */
  requiresEdit?: boolean
}
export interface ShortcutGroup {
  title: string
  items: ShortcutItem[]
}

export const KEYBOARD_SHORTCUTS: ShortcutGroup[] = [
  {
    title: '导航',
    items: [
      { keys: '↑ ↓ ← →', desc: '移动活动单元格' },
      { keys: 'Ctrl + 方向键', desc: '跳到数据区边界' },
      { keys: 'Shift + 方向键', desc: '扩展选区' },
      { keys: 'Home', desc: '移到本行首列' },
      { keys: 'Ctrl + Home', desc: '移到 A1' },
      { keys: 'End', desc: '移到本行末列' },
      { keys: 'Ctrl + End', desc: '移到数据右下角' },
      { keys: 'PageUp / PageDown', desc: '上 / 下翻一屏' },
      { keys: 'Enter', desc: '下移一格' },
      { keys: 'Tab / Shift + Tab', desc: '右 / 左移一格' },
    ],
  },
  {
    title: '选择',
    items: [
      { keys: 'Ctrl + A', desc: '全选' },
      { keys: 'Ctrl + 单击', desc: '多区域加选(不连续选区)' },
    ],
  },
  {
    title: '编辑',
    items: [
      { keys: 'F2', desc: '进入单元格编辑', requiresEdit: true },
      { keys: '任意字符', desc: '直接输入覆盖当前格', requiresEdit: true },
      { keys: 'Delete / Backspace', desc: '清除内容', requiresEdit: true },
      { keys: 'Ctrl + Z', desc: '撤销', requiresEdit: true },
      { keys: 'Ctrl + Y / Ctrl + Shift + Z', desc: '重做', requiresEdit: true },
      { keys: 'Ctrl + E', desc: '快速填充(Flash Fill)', requiresEdit: true },
      { keys: 'Esc', desc: '取消编辑 / 退出格式刷 / 取消选中图片' },
    ],
  },
  {
    title: '剪贴板',
    items: [
      { keys: 'Ctrl + C', desc: '复制选区' },
      { keys: 'Ctrl + V', desc: '粘贴(保留格式)', requiresEdit: true },
    ],
  },
  {
    title: '图片(选中浮动图,编辑模式)',
    items: [
      { keys: 'Delete / Backspace', desc: '删除选中图片', requiresEdit: true },
      { keys: 'Esc', desc: '取消选中 / 退出裁剪', requiresEdit: true },
    ],
  },
]
