/**
 * 极简线性图标(24×24 viewBox,stroke=currentColor)。内置工具栏项按名引用,跨平台一致。
 * 值为 <svg> 内部标记;渲染见 ActionToolbar。
 */
export const TOOLBAR_ICONS: Record<string, string> = {
  // 放大镜
  find: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  // 漏斗
  filter: '<path d="M3 5h18l-7 8.5V20l-4-2.2V13.5z"/>',
  // 漏斗 + 斜杠(清除筛选)
  'clear-filter': '<path d="M3 5h18l-7 8.5V20l-4-2.2V13.5z"/><line x1="3" y1="3" x2="21" y2="21"/>',
  // 上下箭头(排序)
  sort: '<path d="M7 16l3 3 3-3"/><line x1="10" y1="19" x2="10" y2="5"/><path d="M17 8l-3-3-3 3"/><line x1="14" y1="5" x2="14" y2="19"/>',
  // 透视表: 小表格 + 汇总箭头
  'pivot-table': '<rect x="3" y="4" width="13" height="13" rx="1.5"/><line x1="3" y1="8" x2="16" y2="8"/><line x1="7" y1="4" x2="7" y2="17"/><path d="M14 14h7"/><path d="M18 11l3 3-3 3"/>',
  // 条件格式: 渐变色块 + 小滴
  'conditional-format': '<rect x="3" y="4" width="13" height="13" rx="1.5"/><path d="M3 9h13"/><path d="M3 13h13"/><circle cx="18.5" cy="15" r="3"/><path d="M18.5 9.5c1.2 1.4 2 2.7 2 3.8a2 2 0 0 1-4 0c0-1.1.8-2.4 2-3.8z"/>',
  // 数字格式: 百分号 + 小数点(123)
  'number-format': '<text x="2" y="11" font-size="9" font-family="sans-serif" fill="currentColor" stroke="none">123</text><circle cx="5" cy="17" r="1" fill="currentColor" stroke="none"/><path d="M21 6l-7 12"/><circle cx="14.5" cy="8" r="2"/><circle cx="20.5" cy="16" r="2"/>',
  // 格式刷: 刷子
  'format-painter': '<path d="M3 4h12v5H3z"/><path d="M13 6h5v4a2 2 0 0 1-2 2h-5"/><path d="M11 12v3a2 2 0 0 1-2 2H8v3h3v-3"/>',
  // 下载(导出)
  export: '<line x1="12" y1="3" x2="12" y2="15"/><path d="M8 11l4 4 4-4"/><path d="M4 19h16"/>',
  // 放大镜带 +
  zoom: '<circle cx="10" cy="10" r="6"/><line x1="20" y1="20" x2="14.5" y2="14.5"/><line x1="10" y1="7.5" x2="10" y2="12.5"/><line x1="7.5" y1="10" x2="12.5" y2="10"/>',
  // 两个叠框(复制)
  copy: '<rect x="9" y="9" width="11" height="11" rx="1.5"/><path d="M5 15H4V5a1 1 0 0 1 1-1h10v1"/>',
  // 十字线(冻结行列)
  freeze: '<line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="3" x2="9" y2="21"/>',
  // 自动换行:两条文本线 + 折回箭头
  'wrap-text':
    '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="10" y2="18"/>' +
    '<path d="M3 12h15a3 3 0 0 1 0 6h-3"/><polyline points="17 15 14 18 17 21"/>',
  // 模板:文档 + 排版网格
  template:
    '<rect x="4" y="3" width="16" height="18" rx="1.5"/>' +
    '<line x1="4" y1="8" x2="20" y2="8"/>' +
    '<line x1="8" y1="12" x2="16" y2="12"/>' +
    '<line x1="8" y1="16" x2="16" y2="16"/>',
  // 图片工具:山+太阳的图片框 + 小齿轮(批量转换)
  'image-tools':
    '<rect x="3" y="4" width="14" height="14" rx="1.5"/><circle cx="8" cy="9" r="1.5"/>' +
    '<polyline points="3 16 7 12 11 16 14 13 17 16"/>' +
    '<path d="M19 19l2 2M19 21l2-2"/>',
  // 图片(插入):山+太阳的图片框(WPS 图片)
  image:
    '<rect x="3" y="4" width="18" height="16" rx="1.5"/><circle cx="8.5" cy="9" r="1.5"/>' +
    '<polyline points="4 18 9 12 13 16 16 13 20 17"/>',
  // 三点(更多)
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  // —— 1.16.0 开始板块新工具 ——
  // 粗体 B
  bold: '<path d="M7 5h6a3.3 3.3 0 0 1 0 6.5H7z"/><path d="M7 11.5h7a3.3 3.3 0 0 1 0 6.5H7z"/>',
  // 斜体 I
  italic: '<line x1="10" y1="4" x2="19" y2="4"/><line x1="5" y1="20" x2="14" y2="20"/><line x1="15" y1="4" x2="9" y2="20"/>',
  // 下划线 U
  underline: '<path d="M7 4v6a5 5 0 0 0 10 0V4"/><line x1="5" y1="20" x2="19" y2="20"/>',
  // 字体 A
  font: '<path d="M4 18L9 5l5 13"/><line x1="5.6" y1="14" x2="12.4" y2="14"/><path d="M17 18h4"/>',
  // 字号 A↕
  'font-size': '<path d="M3 17L7 6l4 11"/><line x1="4.3" y1="13.5" x2="9.7" y2="13.5"/><path d="M17 8l3-3 3 3"/><path d="M17 16l3 3 3-3"/><line x1="20" y1="5" x2="20" y2="19"/>',
  // 左对齐
  'align-left': '<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="10" x2="13" y2="10"/><line x1="4" y1="14" x2="17" y2="14"/><line x1="4" y1="18" x2="11" y2="18"/>',
  // 居中对齐
  'align-center': '<line x1="4" y1="6" x2="20" y2="6"/><line x1="7" y1="10" x2="17" y2="10"/><line x1="5" y1="14" x2="19" y2="14"/><line x1="8" y1="18" x2="16" y2="18"/>',
  // 右对齐
  'align-right': '<line x1="4" y1="6" x2="20" y2="6"/><line x1="11" y1="10" x2="20" y2="10"/><line x1="7" y1="14" x2="20" y2="14"/><line x1="13" y1="18" x2="20" y2="18"/>',
  // 垂直对齐(上下)
  'align-middle': '<line x1="4" y1="12" x2="20" y2="12"/><path d="M9 8l3-4 3 4"/><path d="M9 16l3 4 3-4"/>',
  // 合并单元格
  merge: '<rect x="3" y="6" width="18" height="12" rx="1"/><line x1="12" y1="6" x2="12" y2="18" stroke-dasharray="2 2"/>',
  // 框线(网格)
  borders: '<rect x="3" y="3" width="18" height="18" rx="1"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="12" y1="3" x2="12" y2="21"/>',
  // 增加缩进
  'indent-inc': '<line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/><path d="M3 9l4 3-4 3z" fill="currentColor" stroke="none"/>',
  // 减少缩进
  'indent-dec': '<line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/><path d="M7 9l-4 3 4 3z" fill="currentColor" stroke="none"/>',
  // 单元格(行列增删)
  cells: '<rect x="3" y="4" width="18" height="16" rx="1"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="15" y1="4" x2="15" y2="20"/>',
  // 增大字号 A▲
  'font-grow': '<path d="M3 17L7 7l4 10"/><line x1="4.3" y1="13.5" x2="9.7" y2="13.5"/><path d="M15 11l3-3 3 3"/><line x1="18" y1="8" x2="18" y2="17"/>',
  // 减小字号 A▼
  'font-shrink': '<path d="M3 17L7 7l4 10"/><line x1="4.3" y1="13.5" x2="9.7" y2="13.5"/><path d="M15 14l3 3 3-3"/><line x1="18" y1="8" x2="18" y2="17"/>',
  // 删除线 S̶
  strike: '<path d="M16 7a4 3 0 0 0-4-2c-2 0-4 1-4 3 0 1.5 1.5 2 4 2.5"/><path d="M8 16a4 3 0 0 0 4 2c2.5 0 4-1.2 4-3"/><line x1="4" y1="12" x2="20" y2="12"/>',
  // 填充色(油漆桶)
  'fill-color': '<path d="M4 12l7-7 7 7-6.5 6.5a1.5 1.5 0 0 1-2 0z"/><path d="M4 12l-1 4 4-1"/><path d="M18.5 15c1 1.3 1.7 2.2 1.7 3a1.7 1.7 0 0 1-3.4 0c0-.8.7-1.7 1.7-3z"/>',
  // 字体颜色(A + 色条)
  'font-color': '<path d="M4 15L8 6l4 9"/><line x1="5.4" y1="12" x2="10.6" y2="12"/><rect x="3" y="19" width="14" height="3" rx="1" fill="currentColor" stroke="none"/>',
  // 垂直对齐:上
  'align-top': '<line x1="4" y1="4" x2="20" y2="4"/><line x1="7" y1="8" x2="17" y2="8"/><line x1="7" y1="12" x2="13" y2="12"/>',
  // 垂直对齐:中
  'align-vmiddle': '<line x1="4" y1="12" x2="20" y2="12"/><line x1="7" y1="7" x2="17" y2="7"/><line x1="7" y1="17" x2="13" y2="17"/>',
  // 垂直对齐:下
  'align-bottom': '<line x1="4" y1="20" x2="20" y2="20"/><line x1="7" y1="16" x2="17" y2="16"/><line x1="7" y1="12" x2="13" y2="12"/>',
  // 百分比 %
  percent: '<circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/><line x1="6" y1="18" x2="18" y2="6"/>',
  // 千分位(逗号样式)
  comma: '<path d="M7 13c1.6 0 2.6-1.1 2.6-2.6S8.4 8 7 8"/><path d="M13 13c1.6 0 2.6-1.1 2.6-2.6S14.4 8 13 8"/><path d="M7 13c0 1.5-.7 2.4-1.7 3M13 13c0 1.5-.7 2.4-1.7 3"/>',
  // 求和 Σ
  autosum: '<path d="M17 5H7l6 7-6 7h10"/>',
  // 粘贴(剪贴板)
  paste: '<rect x="6" y="4" width="12" height="17" rx="1.5"/><rect x="9" y="2.5" width="6" height="3.2" rx="1"/><line x1="9" y1="11" x2="15" y2="11"/><line x1="9" y1="14" x2="15" y2="14"/><line x1="9" y1="17" x2="13" y2="17"/>',
  // 剪切(剪刀)
  cut: '<circle cx="6" cy="6" r="2.4"/><circle cx="6" cy="18" r="2.4"/><line x1="8" y1="7.4" x2="20" y2="16"/><line x1="8" y1="16.6" x2="20" y2="8"/>',
  // 清除格式(橡皮)
  'clear-format': '<path d="M9 20l-5-5a1.5 1.5 0 0 1 0-2l7-7a1.5 1.5 0 0 1 2 0l4 4a1.5 1.5 0 0 1 0 2l-8 8z"/><line x1="9" y1="20" x2="20" y2="20"/><line x1="7" y1="11" x2="14" y2="18"/>',
  // 货币 ¥
  currency: '<path d="M7 5l5 6 5-6"/><line x1="12" y1="11" x2="12" y2="20"/><line x1="8" y1="13.5" x2="16" y2="13.5"/><line x1="8" y1="16.5" x2="16" y2="16.5"/>',
  // 增加小数位 .00↑
  'decimal-inc': '<circle cx="4" cy="18" r="1.2" fill="currentColor" stroke="none"/><line x1="8" y1="20" x2="8" y2="12"/><path d="M6 14l2-2 2 2"/><circle cx="14" cy="18" r="1.2" fill="currentColor" stroke="none"/><circle cx="19" cy="18" r="1.2" fill="currentColor" stroke="none"/>',
  // 减少小数位 .0↓
  'decimal-dec': '<circle cx="4" cy="18" r="1.2" fill="currentColor" stroke="none"/><line x1="8" y1="12" x2="8" y2="20"/><path d="M6 18l2 2 2-2"/><circle cx="14" cy="18" r="1.2" fill="currentColor" stroke="none"/>',
  // 批注(对话气泡)
  comment: '<path d="M4 5h16v11H10l-4 4v-4H4z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="12.5" x2="13" y2="12.5"/>',
  // 新建批注(气泡 + 加号)
  'comment-new': '<path d="M3 5h13v9H8l-3 3v-3H3z"/><path d="M19 3v6M22 6h-6"/>',
  // 删除批注(气泡 + 叉)
  'comment-delete': '<path d="M3 5h13v9H8l-3 3v-3H3z"/><path d="M18 4l4 4m0-4l-4 4"/>',
  // 上一条(气泡 + 左箭头)
  'comment-prev': '<path d="M5 5h14v9h-8l-4 4v-4H5z"/><path d="M14 9.5H9m2.5-2.5L9 9.5l2.5 2.5"/>',
  // 下一条(气泡 + 右箭头)
  'comment-next': '<path d="M5 5h14v9h-8l-4 4v-4H5z"/><path d="M9 9.5h5M11.5 7l2.5 2.5-2.5 2.5"/>',
  // 显示批注(气泡 + 眼睛)
  'comment-show': '<path d="M4 4h16v10H9l-4 4v-4H4z"/><path d="M6 8.5s2-2.5 6-2.5 6 2.5 6 2.5-2 2.5-6 2.5-6-2.5-6-2.5z"/><circle cx="12" cy="8.5" r="1"/>',
  // 锁定单元格(格 + 挂锁)
  'cell-lock': '<rect x="3" y="4" width="18" height="16" rx="1.5"/><rect x="9" y="12" width="6" height="5" rx="0.6"/><path d="M10.2 12v-1.6a1.8 1.8 0 0 1 3.6 0V12"/>',
  // 允许编辑区域(格 + 铅笔)
  'allow-edit-ranges': '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M8 15l1-3 6-6 2 2-6 6z"/><path d="M14 8l2 2"/>',
  // 保护工作表(盾 + 表格)
  'protect-sheet': '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M8.5 11.5l2.5 2.5 4.5-4.5"/>',
  // 保护工作簿(盾 + 书页)
  'protect-workbook': '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 8h6M9 11h6M9 14h4"/>',
  // 共享工作簿(三点连线)
  'share-workbook': '<circle cx="6" cy="12" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8 11l8-4M8 13l8 4"/>',
  // 编辑栏(fx + 输入条)
  'view-formula-bar': '<rect x="3" y="7" width="18" height="6" rx="1"/><text x="5" y="12" font-size="5" font-style="italic" font-family="Georgia,serif" fill="currentColor" stroke="none">fx</text><path d="M11 10h8"/>',
  // 行号列标(表格左上角标)
  'view-headers': '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 8h18M9 4v16"/><rect x="3" y="4" width="6" height="4" fill="currentColor" stroke="none" opacity="0.75"/><rect x="3" y="8" width="6" height="12" fill="currentColor" stroke="none" opacity="0.2"/>',
  // 网格线(九宫格)
  'view-gridlines': '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  // 任务窗格(主区 + 右侧栏)
  'view-taskpane': '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M15 4v16"/><path d="M17 8h2M17 11h2M17 14h2"/>',
  // 填充(向下箭头 + 底条)
  fill: '<line x1="12" y1="3" x2="12" y2="13"/><path d="M8 9l4 4 4-4"/><rect x="4" y="17" width="16" height="3" rx="1"/>',
  // 快速填充(闪电)
  'flash-fill': '<path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/>',
  // 单元格样式(格 + 样式点)
  'cell-styles': '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M7 9h7M7 13h4"/><circle cx="16.5" cy="14" r="2.2"/>',
  // 表格样式(隔行表)
  'table-styles': '<rect x="3" y="4" width="18" height="16" rx="1"/><rect x="3" y="4" width="18" height="4" fill="currentColor" stroke="none" opacity="0.85"/><rect x="3" y="12" width="18" height="4" fill="currentColor" stroke="none" opacity="0.2"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="15" y1="4" x2="15" y2="20"/>',
  // 转换(双向箭头)
  convert: '<path d="M4 8h13"/><path d="M14 5l3 3-3 3"/><path d="M20 16H7"/><path d="M10 13l-3 3 3 3"/>',
  // 重新应用(漏斗 + 循环箭头)
  reapply: '<path d="M3 5h13l-5 6v5l-3-1.5V11z"/><path d="M19 14a3.5 3.5 0 0 1-5.5 2.9"/><path d="M19 11v3h-3"/>',
  // 数据有效性(框 + 对勾)
  'data-validation': '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M8 12.5l2.5 2.5L16 9"/>',
  // 下拉列表(框 + 列表 + 下拉角标)
  'dropdown-list': '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M7 10h6M7 14h6"/><path d="M15.5 9.5l2 2 2-2"/>',
  // 删除重复项(行 + 叉)
  'remove-duplicates': '<rect x="3" y="4" width="12" height="15" rx="1"/><path d="M6 8h6M6 11.5h6M6 15h4"/><path d="M16 15l5 5m0-5l-5 5"/>',
  // 文本分列(一列拆两列 + 分隔箭头)
  'text-to-columns': '<path d="M3 5h6v14H3z"/><path d="M15 5h6v14h-6z"/><path d="M10.5 12h3"/><path d="M12.5 10l1.5 2-1.5 2M11.5 10l-1.5 2 1.5 2"/>',
  // 插入函数(fx)
  fx: '<text x="2" y="17" font-size="14" font-style="italic" font-family="Georgia,serif" fill="currentColor" stroke="none">fx</text>',
  // 函数库(花括号)
  function: '<path d="M8 4c-2 0-3 1-3 4v2c0 1-1 2-2 2 1 0 2 1 2 2v2c0 3 1 4 3 4"/><path d="M16 4c2 0 3 1 3 4v2c0 1 1 2 2 2-1 0-2 1-2 2v2c0 3-1 4-3 4"/>',
  // 计算选项(计算器)
  'calc-options': '<rect x="4" y="3" width="16" height="18" rx="1.5"/><rect x="7" y="6" width="10" height="3" rx="0.5"/><path d="M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01"/>',
  // 重算(双向循环箭头)
  recalc: '<path d="M20 11a8 8 0 0 0-14-4.9L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14 4.9L20 16"/><path d="M20 20v-4h-4"/>',
  // 打印预览(纸 + 放大镜)
  'print-preview': '<path d="M5 3h9l4 4v6" fill="none"/><path d="M14 3v4h4"/><path d="M5 3v18h6"/><circle cx="16" cy="17" r="3.2"/><line x1="18.4" y1="19.4" x2="21" y2="22"/>',
  // 页面设置(纸 + 页边距框)
  'page-setup': '<rect x="5" y="3" width="14" height="18" rx="1"/><rect x="8" y="6.5" width="8" height="11" stroke-dasharray="2 2"/>',
  // 页边距(纸 + 内框 + 四向边距箭头)
  'page-margins': '<rect x="4" y="3" width="16" height="18" rx="1"/><rect x="8" y="7" width="8" height="10" stroke-dasharray="2 2"/><path d="M12 3v4M12 17v4M4 12h4M16 12h4"/>',
  // 纸张方向(横向纸 + 旋转箭头)
  'page-orientation': '<rect x="3" y="7" width="13" height="10" rx="1"/><path d="M18.5 8.5a4 4 0 0 1 1.5 3.5"/><path d="M20.5 9l-.5 3-2.5-1"/>',
  // 纸张大小(纸 + 折角)
  'paper-size': '<path d="M6 3h8l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5"/>',
  // 打印缩放(纸 + 内外向箭头)
  'print-scale': '<rect x="5" y="4" width="14" height="16" rx="1"/><path d="M8 9l2 2-2 2M16 9l-2 2 2 2"/><path d="M10 11h4"/>',
  // 打印标题(表格 + 顶行左列加重)
  'print-titles': '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 9h16" stroke-width="2"/><path d="M9 4v16" stroke-width="2"/>',
  // 打印网格线(满格网格)
  'print-gridlines': '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M9 4v16M15 4v16M3 9.3h18M3 14.6h18"/>',
  // 打印行号列标(表格 + 顶行/左列浅色底=行列头)
  'print-headings': '<rect x="3" y="4" width="18" height="16" rx="1" fill="none"/><rect x="3" y="4" width="18" height="3.6" fill="currentColor" opacity="0.22" stroke="none"/><rect x="3" y="4" width="4" height="16" fill="currentColor" opacity="0.22" stroke="none"/><path d="M7 4v16M3 7.6h18"/>',
  // 打印区域(虚线框 + 十字)
  'print-area': '<rect x="3" y="5" width="18" height="14" rx="1" stroke-dasharray="3 2"/><path d="M9 12h6M12 9v6"/>',
  // 分页符(左右页边 + 中间断线)
  'page-breaks': '<line x1="3" y1="4" x2="3" y2="20"/><line x1="21" y1="4" x2="21" y2="20"/><line x1="7" y1="12" x2="17" y2="12" stroke-dasharray="2.5 2"/>',
  // 背景/水印(带斜纹的页 + 图片角)
  background: '<rect x="3" y="4" width="18" height="16" rx="1"/><circle cx="8" cy="9" r="1.5"/><path d="M4 17l4-4 3 3 4-4 5 5"/>',
  // 齿轮(设置)
  settings:
    '<circle cx="12" cy="12" r="3"/>' +
    '<path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  // 下拉小箭头
  caret: '<path d="M6 9l6 6 6-6"/>',
}

/** 把图标内部标记包成完整 <svg>(16×16,stroke=currentColor) */
export function svgWrap(inner: string): string {
  return (
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    inner +
    '</svg>'
  )
}
