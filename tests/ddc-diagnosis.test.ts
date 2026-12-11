import { describe, expect, it } from 'vitest'
import { diagnoseDdcIssue } from '../src/shared/ddc-diagnosis'
import { errorGuidance } from '../src/shared/error-guidance'

describe('DDC failure self-diagnosis', () => {
  it('stays hidden when tests are idle or confirmed without DDC errors', () => {
    expect(
      diagnoseDdcIssue({
        platform: 'win32',
        errorMessage: null,
        localStatus: 'confirmed',
        peerStatus: 'confirmed',
      }),
    ).toBeNull()
  })

  it('gives Windows-specific guidance when SetVCPFeature fails', () => {
    const diag = diagnoseDdcIssue({
      platform: 'win32',
      errorMessage: 'SetVCPFeature(0x60) 失败',
      localStatus: 'failed',
      peerStatus: 'idle',
    })
    expect(diag).not.toBeNull()
    expect(diag?.title).toContain('Windows')
    expect(diag?.steps.some((s) => s.includes('Monitorian'))).toBe(true)
  })

  it('gives macOS-specific guidance when m1ddc fails', () => {
    const diag = diagnoseDdcIssue({
      platform: 'darwin',
      errorMessage: 'm1ddc display ... Invalid or unsupported DDC/CI reply',
      localStatus: 'idle',
      peerStatus: 'idle',
    })
    expect(diag).not.toBeNull()
    expect(diag?.title).toContain('macOS')
    expect(diag?.steps.some((s) => s.includes('BetterDisplay'))).toBe(true)
  })

  it('gives mapping mismatch guidance when picture did not switch', () => {
    const diag = diagnoseDdcIssue({
      platform: 'win32',
      errorMessage: null,
      localStatus: 'confirmed',
      peerStatus: 'mismatch',
    })
    expect(diag).not.toBeNull()
    expect(diag?.title).toContain('画面未切到预期电脑')
    expect(diag?.steps.length).toBe(3)
  })

  it('routes SetVCPFeature errors in errorGuidance to DDC troubleshooting', () => {
    const guidance = errorGuidance({
      action: 'switch',
      message: 'SetVCPFeature(0x60) failed',
    })
    expect(guidance.destination).toBe('display')
    expect(guidance.label).toContain('DDC')
  })
})
