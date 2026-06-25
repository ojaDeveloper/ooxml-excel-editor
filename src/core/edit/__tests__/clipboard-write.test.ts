import { describe, it, expect, afterEach, vi } from 'vitest'
import { writeClipboard } from '../clipboard-write'

// node 环境默认无 document/navigator;这里按需注入全局(navigator 在 node 是只读 getter,
// 必须走 vi.stubGlobal),验证 writeClipboard 的双路径选择:
//  - 安全上下文(navigator.clipboard.write 可用)→ 走异步 API,不触 execCommand
//  - 非安全上下文(navigator.clipboard 为 undefined,内网/HTTP)→ 退到 document.execCommand('copy')
//  - headless(无 document)→ 返回 false 不崩

afterEach(() => vi.unstubAllGlobals())

describe('writeClipboard 双路径(救活非 HTTPS / 内网部署)', () => {
  it('安全上下文:navigator.clipboard.write 可用 → 走异步 API,写双 MIME,不触 execCommand', async () => {
    let written: Record<string, unknown> | null = null
    let execCalled = false
    vi.stubGlobal(
      'ClipboardItem',
      class {
        data: Record<string, unknown>
        constructor(d: Record<string, unknown>) {
          this.data = d
        }
      },
    )
    vi.stubGlobal('navigator', {
      clipboard: {
        write: async (items: Array<{ data: Record<string, unknown> }>) => {
          written = items[0].data
        },
      },
    })
    vi.stubGlobal('document', { execCommand: () => ((execCalled = true), true) })

    const ok = await writeClipboard('a\tb', '<table><tr><td>a</td><td>b</td></tr></table>')
    expect(ok).toBe(true)
    expect(written).not.toBeNull()
    expect(Object.keys(written!)).toEqual(['text/plain', 'text/html'])
    expect(execCalled).toBe(false)
  })

  it('非安全上下文:navigator.clipboard 为 undefined → 退到 execCommand,监听器收到 tsv + html 双 MIME', async () => {
    vi.stubGlobal('navigator', {}) // 非 HTTPS 非 loopback:无 clipboard
    vi.stubGlobal('ClipboardItem', undefined)

    const setData: Record<string, string> = {}
    let copyListener: ((e: unknown) => void) | null = null
    const ta = { value: '', setAttribute() {}, style: {}, focus() {}, select() {}, setSelectionRange() {}, remove() {} }
    vi.stubGlobal('document', {
      createElement: () => ta,
      body: { appendChild() {} },
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        if (type === 'copy') copyListener = fn
      },
      removeEventListener() {},
      execCommand: (cmd: string) => {
        if (cmd === 'copy' && copyListener) {
          copyListener({
            clipboardData: { setData: (mime: string, v: string) => (setData[mime] = v) },
            preventDefault() {},
          })
        }
        return true
      },
    })
    vi.stubGlobal('window', { getSelection: () => null })

    const ok = await writeClipboard('x\ty', '<table>html</table>')
    expect(ok).toBe(true)
    expect(ta.value).toBe('x\ty') // textarea 兜底纯文本
    expect(setData['text/plain']).toBe('x\ty')
    expect(setData['text/html']).toBe('<table>html</table>')
  })

  it('异步 API 抛异常(无权限)→ 落到 execCommand 兜底', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => { throw new Error('NotAllowed') } } })
    vi.stubGlobal('ClipboardItem', undefined)
    let execCalled = false
    const ta = { value: '', setAttribute() {}, style: {}, focus() {}, select() {}, setSelectionRange() {}, remove() {} }
    vi.stubGlobal('document', {
      createElement: () => ta,
      body: { appendChild() {} },
      addEventListener() {},
      removeEventListener() {},
      execCommand: () => ((execCalled = true), true),
    })
    vi.stubGlobal('window', { getSelection: () => null })

    const ok = await writeClipboard('only-text')
    expect(execCalled).toBe(true)
    expect(ok).toBe(true)
  })

  it('headless(无 document)→ 返回 false,不崩', async () => {
    vi.stubGlobal('navigator', undefined)
    vi.stubGlobal('ClipboardItem', undefined)
    vi.stubGlobal('document', undefined)
    vi.stubGlobal('window', undefined)
    const ok = await writeClipboard('a\tb', '<table></table>')
    expect(ok).toBe(false)
  })
})
