import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getLocalePreference,
  isEnglish,
  locale,
  setLocale,
  setLocalePreference,
  t,
  toggleLocale,
} from '../src/i18n'
import { enMessages } from '../src/i18n/en'
import { translateRuntimeMessage } from '../src/i18n/runtime-messages'
import { diagnoseDdcIssue } from '../src/shared/ddc-diagnosis'
import { errorGuidance } from '../src/shared/error-guidance'
import { stageLabels } from '../src/shared/switch-progress'
import { transferLabels } from '../src/shared/transfers'
import { actionLabels } from '../src/shared/workspace'

function collectSourceFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'i18n') continue
      results.push(...collectSourceFiles(full))
    } else if (entry.name.endsWith('.vue') || entry.name.endsWith('.ts')) {
      results.push(full)
    }
  }
  return results
}

function extractPlaceholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
}

describe('i18n', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    setLocale('zh-CN')
  })

  it('supports system-follow locale preference and resolves navigator.language', () => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] })
    setLocalePreference('system')
    expect(getLocalePreference()).toBe('system')
    expect(locale.value).toBe('en')
    expect(isEnglish.value).toBe(true)

    vi.stubGlobal('navigator', { language: 'zh-CN', languages: ['zh-CN'] })
    setLocalePreference('system')
    expect(locale.value).toBe('zh-CN')
    expect(isEnglish.value).toBe(false)

    setLocale('en')
    expect(getLocalePreference()).toBe('en')
    expect(locale.value).toBe('en')
  })

  it('defaults to zh-CN in Node/test environments and toggles cleanly', () => {
    expect(locale.value).toBe('zh-CN')
    expect(isEnglish.value).toBe(false)
    expect(t('工作台')).toBe('工作台')
    expect(t('输入源 {value}', { value: 17 })).toBe('输入源 17')

    toggleLocale()
    expect(locale.value).toBe('en')
    expect(isEnglish.value).toBe(true)
    expect(t('工作台')).toBe('Dashboard')
    expect(t('输入源 {value}', { value: 17 })).toBe('Input 17')

    toggleLocale()
    expect(locale.value).toBe('zh-CN')
  })

  it('translates DDC diagnosis and error guidance in English', () => {
    setLocale('en')
    const diagnosis = diagnoseDdcIssue({
      platform: 'win32',
      errorMessage: 'SetVCPFeature failed',
      localStatus: 'failed',
      peerStatus: 'idle',
    })
    expect(diagnosis?.title).toBe('Windows DDC command failed')
    expect(diagnosis?.steps.length).toBeGreaterThan(0)

    const guidance = errorGuidance({
      action: 'start',
      message: 'connection refused on TCP port',
    })
    expect(guidance.label).toBe('Check Connection')
  })

  it('covers 100% of t() keys and lookup maps in enMessages with matching placeholders', () => {
    const srcDir = resolve(process.cwd(), 'src')
    const files = collectSourceFiles(srcDir)
    const callPattern = /(?<![\w$])t\(\s*(['"])((?:\\.|(?!\1).)*?)\1/gs

    const keys = new Set<string>([
      ...Object.values(stageLabels),
      ...Object.values(transferLabels),
      ...Object.values(actionLabels).filter((v): v is string => typeof v === 'string'),
    ])

    for (const file of files) {
      const content = readFileSync(file, 'utf8')
      for (const match of content.matchAll(callPattern)) {
        const key = match[2].replace(/\\'/g, "'").replace(/\\"/g, '"')
        keys.add(key)
      }
    }

    const missing: string[] = []
    const badPlaceholders: string[] = []

    for (const key of keys) {
      const translated = enMessages[key]
      if (!translated || !translated.trim()) {
        missing.push(key)
        continue
      }
      const expected = extractPlaceholders(key)
      const actual = extractPlaceholders(translated)
      if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        badPlaceholders.push(`${key} -> ${translated}`)
      }
    }

    expect(missing).toEqual([])
    expect(badPlaceholders).toEqual([])
  })

  it('translates backend runtime activity log messages in English mode', () => {
    setLocale('zh-CN')
    expect(translateRuntimeMessage('键鼠已切换')).toBe('键鼠已切换')

    setLocale('en')
    expect(translateRuntimeMessage('键鼠已切换')).toBe('Keyboard & mouse switched')
    expect(
      translateRuntimeMessage('共享已停止，已请求恢复显示输出；请以显示器实际画面为准'),
    ).toBe('Sharing stopped and display output restore requested; check your actual monitor screen')
    expect(
      translateRuntimeMessage('来自 192.168.17.144:61807 的连接结束：对端连接已断开'),
    ).toBe('Connection from 192.168.17.144:61807 closed: Peer connection closed')
    expect(
      translateRuntimeMessage(
        '已完成输出与键鼠切换，无需手动确认；若显示器未自动选源，可重试或恢复输出。软件无法直接读取实际输入源。',
      ),
    ).toContain('Output and keyboard/mouse switched')
    expect(translateRuntimeMessage('已与 DESKTOP-SQN5V9I 建立加密连接')).toBe(
      'Encrypted connection established with DESKTOP-SQN5V9I',
    )
    setLocale('zh-CN')
  })
})
