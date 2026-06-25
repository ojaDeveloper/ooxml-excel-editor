/**
 * 框架无关的剪贴板写入 helper(双路径,救活内网/非 HTTPS 部署)。
 *
 * 背景:`navigator.clipboard.write` / `writeText` 受浏览器 Secure Context 约束 ——
 * 非 HTTPS 且非 loopback(如内网 `http://192.168.x.x:port`)下 `navigator.clipboard` 为
 * `undefined`,直接调用会抛 TypeError。企业内网应用(OKR/ERP/工单)普遍不挂 HTTPS,
 * 这类用户原本完全用不了复制。
 *
 * 双路径(从最优雅退到最兜底):
 *  1) 异步 Clipboard API —— 安全上下文走这里,有 ClipboardItem 时同时写 text/plain + text/html
 *     保留富格式;否则退 writeText(纯文本)。
 *  2) document.execCommand('copy') —— 非安全上下文兜底(参考 copy-to-clipboard / clipboard-copy)。
 *     临时挂 'copy' 监听器在 clipboardData 上 setData 双 MIME(富表格仍能粘进 Excel/Word),
 *     配合屏外 <textarea> + select() 满足浏览器"需有 selection"的要求。
 *
 * headless/SSR(typeof document === 'undefined')直接返回 false,不崩(core 可在 Node 跑)。
 */

type ClipItemCtor = typeof ClipboardItem

/** 异步 Clipboard API 路径(安全上下文 / loopback)。失败抛异常,由调用方落到 execCommand 兜底。 */
async function writeViaClipboardApi(tsv: string, html?: string): Promise<boolean> {
  const clip = (globalThis as { navigator?: Navigator }).navigator?.clipboard
  if (!clip) return false
  const ClipItem = (globalThis as unknown as { ClipboardItem?: ClipItemCtor }).ClipboardItem
  if (ClipItem && clip.write && html != null) {
    await clip.write([
      new ClipItem({
        'text/plain': new Blob([tsv], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      }),
    ])
    return true
  }
  if (clip.writeText) {
    await clip.writeText(tsv)
    return true
  }
  return false
}

/** document.execCommand('copy') 兜底路径(非安全上下文)。监听器写双 MIME,textarea 保底纯文本。 */
function writeViaExecCommand(tsv: string, html?: string): boolean {
  if (typeof document === 'undefined') return false
  const listener = (e: ClipboardEvent) => {
    const dt = e.clipboardData
    if (!dt) return
    dt.setData('text/plain', tsv)
    if (html != null) dt.setData('text/html', html)
    e.preventDefault()
  }
  // 记下原 selection,复制后还原(别破坏用户在页面里已有的选区)
  const sel = typeof window !== 'undefined' ? window.getSelection?.() : null
  const prevRanges: Range[] = []
  if (sel) for (let i = 0; i < sel.rangeCount; i++) prevRanges.push(sel.getRangeAt(i))

  const ta = document.createElement('textarea')
  ta.value = tsv
  // 屏外但仍可聚焦/选中(display:none 会让 select() 失效)
  ta.setAttribute('readonly', '')
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;pointer-events:none;'
  document.body.appendChild(ta)

  let ok = false
  try {
    document.addEventListener('copy', listener)
    ta.focus()
    ta.select()
    ta.setSelectionRange(0, ta.value.length)
    ok = document.execCommand('copy')
  } catch {
    ok = false
  } finally {
    document.removeEventListener('copy', listener)
    ta.remove()
    if (sel && prevRanges.length) {
      sel.removeAllRanges()
      for (const r of prevRanges) sel.addRange(r)
    }
  }
  return ok
}

/**
 * 把 TSV(text/plain)+ 可选 HTML(text/html 富格式)写进系统剪贴板。
 * 安全上下文走异步 Clipboard API;不可用 / 抛异常时退到 document.execCommand('copy')。
 * 返回是否成功(两条路径都失败 → false;现有调用方对失败保持静默,语义不变)。
 */
export async function writeClipboard(tsv: string, html?: string): Promise<boolean> {
  try {
    if (await writeViaClipboardApi(tsv, html)) return true
  } catch {
    /* 异步路径在非安全上下文 / 无权限时抛异常 → 落到 execCommand 兜底 */
  }
  return writeViaExecCommand(tsv, html)
}
