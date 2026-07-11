/** 操作栏解析后的按钮(ExcelViewer 算好 handler/active/disabled,ActionToolbar 只管渲染) */
export interface ResolvedToolbarItem {
  id: string
  /** 'button'(默认) | 'separator'(竖分隔) | 'rowbreak'(小按钮换行标记,WPS 两行排版用) */
  type?: 'button' | 'separator' | 'rowbreak'
  /** 内联 SVG 内部标记(优先);否则用 icon 文本/emoji */
  iconSvg?: string
  icon?: string
  label?: string
  title?: string
  active?: boolean
  disabled?: boolean
  onClick?: () => void
  /** 下拉项:鼠标悬停 / 移出回调(如 WPS 冻结项悬停高亮将冻结区域)。菜单在 mouseenter/mouseleave 调,disabled 项不调。 */
  onHover?: () => void
  onHoverEnd?: () => void
  /** 下拉子菜单(已解析) */
  items?: ResolvedToolbarItem[]
  /** 下拉项:点击后**保持菜单打开**(如模式单选:选完可继续点动作项)。默认点击即关。 */
  keepOpen?: boolean
  /** 下拉项:色块(#RRGGBB)—— 调色板用,菜单里渲染成彩色小方块 */
  swatch?: string
  /** 下拉项:输入框(字体名/字号/自定义颜色)—— 菜单里渲染成输入,回车/失焦提交 */
  input?: { placeholder?: string; value?: string; onCommit: (value: string) => void }
  /** WPS 面板大小(large 大按钮图标在上文字在下 / small 小图标);Ribbon 分组渲染用 */
  size?: 'large' | 'small'
  /** small 按钮默认只显图标;置 true 强制显示文字标签(如 WPS 打印网格线/行号列标 复选式带字) */
  showLabel?: boolean
  /** 来源: 内置 / 组件配置自定义 / 插件 —— 用于分组分隔线 */
  kind: 'builtin' | 'custom' | 'plugin'
}
