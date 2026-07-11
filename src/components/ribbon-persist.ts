/**
 * Ribbon 用户态持久化(localStorage)—— 中性、SSR 安全、可 opt-out。
 *
 * 用户在设置面板里改板块(新建/改名/删除/分配工具/重排)后,存到 localStorage;
 * 下次挂载 resolveRibbon 时并入(见 ribbon-types.mergeUserState)。
 *
 * 全部访问都 guard `typeof window` + try/catch,SSR / 隐私模式 / 配额满 都不炸。
 */
import type { RibbonUserState } from './ribbon-types'

export const RIBBON_STORAGE_PREFIX = 'ooxml-excel-editor.ribbon'

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null // Safari 隐私模式访问 localStorage 会抛
  }
}

/** 读持久化用户态;损坏 / 版本不符 → 返 null(回退默认布局)。 */
export function loadRibbonState(key: string): RibbonUserState | null {
  const ls = safeStorage()
  if (!ls || !key) return null
  try {
    const raw = ls.getItem(key)
    if (!raw) return null
    const obj = JSON.parse(raw) as RibbonUserState
    if (!obj || obj.v !== 1 || !Array.isArray(obj.sections)) return null
    return obj
  } catch {
    return null
  }
}

/** 写持久化用户态。 */
export function saveRibbonState(key: string, state: RibbonUserState): void {
  const ls = safeStorage()
  if (!ls || !key) return
  try {
    ls.setItem(key, JSON.stringify(state))
  } catch {
    /* 配额满 / 禁用 → 静默(会话内仍生效) */
  }
}

/** 清持久化(设置面板"重置"→ 回默认布局)。 */
export function clearRibbonState(key: string): void {
  const ls = safeStorage()
  if (!ls || !key) return
  try {
    ls.removeItem(key)
  } catch {
    /* 忽略 */
  }
}
