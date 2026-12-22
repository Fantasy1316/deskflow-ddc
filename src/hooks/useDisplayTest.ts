import { useCallback, useEffect, useRef, useState } from 'react'
import type { Config } from '../shared/types'
import type { ActionRunner } from '../shared/workspace'
import { mappingSignature } from '../shared/ddc'

export type TestStatus = 'idle' | 'sending' | 'sent' | 'confirmed' | 'mismatch' | 'failed'
export type InputTarget = 'local' | 'peer'

export function useDisplayTest(config: Config, execute: ActionRunner) {
  const signature = mappingSignature(config)
  const generationRef = useRef(0)
  const [results, setResults] = useState<Record<InputTarget, TestStatus>>({
    local: 'idle',
    peer: 'idle',
  })
  const [remembered, setRemembered] = useState(false)
  const [returnedLocal, setReturnedLocal] = useState(false)

  useEffect(() => {
    generationRef.current++
    setResults({ local: 'idle', peer: 'idle' })
    setRemembered(false)
    setReturnedLocal(false)
  }, [signature])

  const test = useCallback(
    async (target: InputTarget) => {
      const value = target === 'local' ? config.localInput : config.peerInput
      if (value === null || results[target] === 'sending') return
      const before = generationRef.current
      setResults((prev) => ({ ...prev, [target]: 'sending' }))
      setRemembered(false)
      setReturnedLocal(false)
      const accepted = await execute({ type: 'testInput', value })
      if (before === generationRef.current) {
        setResults((prev) => ({ ...prev, [target]: accepted ? 'sent' : 'failed' }))
      }
    },
    [config.localInput, config.peerInput, results, execute],
  )

  const confirm = useCallback(
    (target: InputTarget, correct: boolean) => {
      setResults((prev) => {
        if (prev[target] !== 'sent') return prev
        const next = { ...prev, [target]: (correct ? 'confirmed' : 'mismatch') as TestStatus }
        if (target === 'local') {
          setReturnedLocal(correct && prev.peer === 'confirmed')
        }
        return next
      })
    },
    [],
  )

  const canRemember =
    returnedLocal && results.local === 'confirmed' && results.peer === 'confirmed'

  const remember = useCallback(async () => {
    if (!canRemember) return
    const before = generationRef.current
    const accepted = await execute({ type: 'rememberDdcProfile' })
    if (before === generationRef.current) setRemembered(accepted)
  }, [canRemember, execute])

  return { results, test, confirm, canRemember, remembered, remember }
}
