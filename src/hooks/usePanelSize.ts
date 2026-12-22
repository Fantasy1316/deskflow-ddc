import { useEffect, useRef } from 'react'

export function usePanelSize(
  element: () => HTMLElement | null,
  resize: (height: number) => unknown,
) {
  const elementRef = useRef(element)
  const resizeRef = useRef(resize)
  elementRef.current = element
  resizeRef.current = resize

  useEffect(() => {
    const node = elementRef.current()
    if (!node || typeof ResizeObserver === 'undefined') return
    let frame = 0
    let previous = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const height = Math.ceil(node.getBoundingClientRect().height)
        if (height !== previous) {
          previous = height
          void resizeRef.current(height)
        }
      })
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])
}
