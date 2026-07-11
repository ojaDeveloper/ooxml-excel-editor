/**
 * 快速填充(Flash Fill,Ctrl+E)启发式引擎 —— 框架无关、纯函数、零依赖。
 *
 * 心智模型:用户在目标列已手打了 1~N 个"样例输出",快速填充从**左侧源列**推断出一段
 * 变换程序(拼接 / 分词提取 / 定位截取),再套到目标列其余空行。
 *
 * 这是**启发式子集**(非微软 PROSE 全量合成),覆盖日常最常见几类:
 *  - 拼接带分隔符:  ["张","三"]        → "张 三"      (full + 字面量 + full)
 *  - 分词取某段:    "john smith"       → "john"       (按空格分词取第 0 段)
 *  - 取末段:        "a-b-c"            → "c"          (按 '-' 分词取倒数第 1 段)
 *  - 域名/账号:     "u@ex.com"         → "ex.com"     (按 '@' 分词取第 1 段)
 *  - 定位截取:      "2026-07"          → "26"         (定长子串,兜底,较脆)
 *
 * 不做(诚实边界):大小写/格式变换、条件逻辑、数字运算、跨行不同结构的自适应重合成。
 */

/** 参与分词的候选分隔符(每个 token part 只记录用到的那一个,保证域名/通用互不串)。 */
const DELIMS = [' ', ',', '@', '/', '\t', '-', '_', '.', ':', '|']
/** 源片段最短可接受匹配长度(短于此按字面量,避免命中单个公共字符)。 */
const MIN_SRC_MATCH = 2

export type FlashPart =
  | { kind: 'lit'; text: string }
  | { kind: 'full'; col: number }
  | { kind: 'token'; col: number; index: number; fromEnd: boolean; delim: string }
  | { kind: 'substr'; col: number; start: number; len: number }

export interface FlashProgram { parts: FlashPart[] }

/** 按单个分隔符分词,丢空段。 */
function tokenize(s: string, delim: string): string[] {
  return s.split(delim).filter((t) => t.length > 0)
}

interface Candidate { part: FlashPart; len: number; generality: number }

/** 在 output 的 pos 处,找最长、最泛化的源派生匹配;无则 null。 */
function bestPartAt(sources: string[], output: string, pos: number): { part: FlashPart; len: number } | null {
  const cands: Candidate[] = []
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i]
    if (!s) continue
    // full:整段源
    if (output.startsWith(s, pos)) cands.push({ part: { kind: 'full', col: i }, len: s.length, generality: 3 })
    // token:按各分隔符分词后某段
    for (const delim of DELIMS) {
      if (s.indexOf(delim) < 0) continue
      const toks = tokenize(s, delim)
      for (let k = 0; k < toks.length; k++) {
        if (output.startsWith(toks[k], pos)) {
          const fromEnd = k === toks.length - 1
          cands.push({ part: { kind: 'token', col: i, index: fromEnd ? 0 : k, fromEnd, delim }, len: toks[k].length, generality: 2 })
        }
      }
    }
    // substr:源里任意起点的最长子串(定长,兜底;需 ≥MIN_SRC_MATCH 防命中公共单字符)
    for (let start = 0; start < s.length; start++) {
      let len = 0
      while (start + len < s.length && pos + len < output.length && s[start + len] === output[pos + len]) len++
      if (len >= MIN_SRC_MATCH) cands.push({ part: { kind: 'substr', col: i, start, len }, len, generality: 1 })
    }
  }
  let best: Candidate | undefined
  for (const c of cands) if (!best || c.len > best.len || (c.len === best.len && c.generality > best.generality)) best = c
  return best ? { part: best.part, len: best.len } : null
}

/** 从一个样例(源单元格数组 + 目标输出)合成程序;output 为空返 null。 */
export function synthesizeFlashFill(sources: string[], output: string): FlashProgram | null {
  if (!output) return null
  const parts: FlashPart[] = []
  const appendLit = (ch: string) => {
    const last = parts[parts.length - 1]
    if (last && last.kind === 'lit') last.text += ch
    else parts.push({ kind: 'lit', text: ch })
  }
  let pos = 0
  while (pos < output.length) {
    const m = bestPartAt(sources, output, pos)
    if (m) { parts.push(m.part); pos += m.len }
    else { appendLit(output[pos]); pos += 1 }
  }
  return { parts }
}

/** 用程序在某行的源上生成输出;引用越界返 null。 */
export function applyFlashProgram(prog: FlashProgram, sources: string[]): string | null {
  let out = ''
  for (const p of prog.parts) {
    if (p.kind === 'lit') { out += p.text; continue }
    const s = sources[p.col]
    if (s == null) return null
    if (p.kind === 'full') { out += s; continue }
    if (p.kind === 'token') {
      const toks = tokenize(s, p.delim)
      const idx = p.fromEnd ? toks.length - 1 - p.index : p.index
      if (idx < 0 || idx >= toks.length) return null
      out += toks[idx]
      continue
    }
    // substr
    if (p.start >= s.length) return null
    out += s.slice(p.start, p.start + p.len)
  }
  return out
}

/**
 * 高层推断:源矩阵 rows(每行为源列文本数组)+ 已知样例行 → 推断程序并生成其余行输出。
 * 多样例时优先选一个"能重现全部样例"的程序;都不满足则用首样例的程序。返 null = 无法合成。
 */
export function inferFlashFill(
  rows: string[][],
  examples: Array<{ row: number; output: string }>,
): { program: FlashProgram; outputs: Array<{ row: number; value: string }> } | null {
  if (!examples.length) return null
  const reproducesAll = (prog: FlashProgram) =>
    examples.every((ex) => applyFlashProgram(prog, rows[ex.row]) === ex.output)
  // 尝试从每个样例合成,取第一个能重现全部样例的;否则退回首样例程序
  let program: FlashProgram | null = null
  for (const ex of examples) {
    const p = synthesizeFlashFill(rows[ex.row], ex.output)
    if (p && reproducesAll(p)) { program = p; break }
  }
  if (!program) program = synthesizeFlashFill(rows[examples[0].row], examples[0].output)
  if (!program || !program.parts.length) return null
  const exampleRows = new Set(examples.map((e) => e.row))
  const outputs: Array<{ row: number; value: string }> = []
  for (let r = 0; r < rows.length; r++) {
    if (exampleRows.has(r)) continue
    if (rows[r].every((c) => !c || !c.trim())) continue // 整行源皆空,跳过
    const v = applyFlashProgram(program, rows[r])
    if (v != null && v !== '') outputs.push({ row: r, value: v })
  }
  return outputs.length ? { program, outputs } : null
}
