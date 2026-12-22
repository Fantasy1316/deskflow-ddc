import { useEffect, useRef, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { t } from '../i18n'

interface FileDrag {
  kind: 'enter' | 'over' | 'leave' | 'drop'
  position?: { x: number; y: number }
  token?: string
  error?: string
}

export function useFileDrop(
  element: () => HTMLElement | null,
  disabled: boolean,
  send: (token: string) => void,
  target = 'main',
) {
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const elementRef = useRef(element)
  const disabledRef = useRef(disabled)
  const sendRef = useRef(send)
  elementRef.current = element
  disabledRef.current = disabled
  sendRef.current = send

  useEffect(() => {
    if (!isTauri()) return
    let disposed = false
    let unlisten: (() => void) | undefined
    ;(async () => {
      try {
        const stop = await listen<FileDrag>(
          'file-drag',
          ({ payload }) => {
            if (disposed) return
            if (payload.kind === 'leave' || disabledRef.current) {
              setDragging(false)
              return
            }
            const rect = elementRef.current()?.getBoundingClientRect()
            const x = payload.position?.x ?? NaN
            const y = payload.position?.y ?? NaN
            const inside =
              !!rect && x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom
            setDragging(inside && payload.kind !== 'drop')
            if (payload.kind !== 'drop' || !inside) return
            setError(payload.error ?? '')
            if (payload.token && !payload.error) sendRef.current(payload.token)
          },
          { target },
        )
        if (disposed) stop()
        else unlisten = stop
      } catch (e) {
        if (!disposed) setError(t('无法启用拖放，可点击选择文件：{error}', { error: String(e) }))
      }
    })()
    return () => {
      disposed = true
      setDragging(false)
      unlisten?.()
    }
  }, [target])

  return { dragging, error }
}
