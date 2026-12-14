import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { isEnglish, locale, setLocale, t, toggleLocale } from '../src/i18n'
import { enMessages } from '../src/i18n/en'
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
    setLocale('zh-CN')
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
})
