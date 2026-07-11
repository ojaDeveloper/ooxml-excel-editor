// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { loadRibbonState, saveRibbonState, clearRibbonState, RIBBON_STORAGE_PREFIX } from '../ribbon-persist'
import type { RibbonUserState } from '../ribbon-types'

// jsdom 提供 window.localStorage
const KEY = 'test.ribbon'
const sample: RibbonUserState = {
  v: 1,
  sections: [{ id: 'home', name: '开始', editable: true, tools: ['copy'] }],
  activeSectionId: 'home',
}

describe('ribbon-persist(localStorage 往返)', () => {
  beforeEach(() => localStorage.clear())

  it('save → load 往返一致', () => {
    saveRibbonState(KEY, sample)
    expect(loadRibbonState(KEY)).toEqual(sample)
  })

  it('无数据 → load 返 null', () => {
    expect(loadRibbonState(KEY)).toBeNull()
  })

  it('clear 后 load 返 null', () => {
    saveRibbonState(KEY, sample)
    clearRibbonState(KEY)
    expect(loadRibbonState(KEY)).toBeNull()
  })

  it('版本不符(v≠1)→ load 返 null(向前迁移安全)', () => {
    localStorage.setItem(KEY, JSON.stringify({ ...sample, v: 2 }))
    expect(loadRibbonState(KEY)).toBeNull()
  })

  it('损坏 JSON → load 返 null(不抛)', () => {
    localStorage.setItem(KEY, '{not json')
    expect(loadRibbonState(KEY)).toBeNull()
  })

  it('空 key → 静默 no-op', () => {
    expect(() => saveRibbonState('', sample)).not.toThrow()
    expect(loadRibbonState('')).toBeNull()
  })

  it('默认前缀常量存在', () => {
    expect(RIBBON_STORAGE_PREFIX).toBeTruthy()
  })

  it('localStorage 抛错时不炸(配额/隐私模式)', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(() => saveRibbonState(KEY, sample)).not.toThrow()
    spy.mockRestore()
  })
})
