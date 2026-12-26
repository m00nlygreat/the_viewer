import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { zoomAt, type CanvasLayout } from './canvas'

interface Point { x: number; y: number }
interface Pinch extends Point { distance: number }

export function useCanvasGestures(
  viewport: RefObject<HTMLDivElement | null>,
  setLayout: Dispatch<SetStateAction<CanvasLayout>>,
  drag: RefObject<unknown>,
) {
  const cursor = useRef<Point | null>(null)

  useEffect(() => {
    const element = viewport.current!
    let touch: Pinch | null = null
    let webkit: Pinch | null = null

    function point(clientX: number, clientY: number) {
      const bounds = element.getBoundingClientRect()
      return { x: clientX - bounds.left, y: clientY - bounds.top }
    }
    function remember(event: PointerEvent) {
      if (event.pointerType === 'mouse') cursor.current = point(event.clientX, event.clientY)
    }
    function wheel(event: WheelEvent) {
      const anchor = point(event.clientX, event.clientY)
      cursor.current = anchor
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1
      const dx = event.deltaX * unit
      const dy = event.deltaY * unit
      if (event.ctrlKey || event.metaKey) {
        // Chromium reports trackpad pinches as small Ctrl+wheel deltas.
        event.preventDefault()
        if (webkit || touch) return
        const factor = Math.exp(-dy * (Math.abs(dy) < 40 ? 0.01 : 0.002))
        setLayout((old) => zoomAt(old, old.zoom * factor, anchor.x, anchor.y))
        return
      }
      const inner = event.target instanceof Element && event.target.closest('pre, .markdown-table-scroll')
      if (inner && (dx || event.shiftKey) && inner.scrollWidth > inner.clientWidth) return
      event.preventDefault()
      const horizontal = event.shiftKey && !dx
      setLayout((old) => ({ ...old, left: old.left + (horizontal ? dy : dx), top: old.top + (horizontal ? 0 : dy) }))
    }

    function update(previous: Pinch, next: Pinch) {
      const ratio = previous.distance > 0 && next.distance > 0 ? next.distance / previous.distance : 1
      setLayout((old) => zoomAt(old, old.zoom * ratio, previous.x, previous.y, next.x, next.y))
    }

    function fingers(list: TouchList): Pinch | null {
      const a = list[0]
      if (!a) return null
      const b = list[1] ?? a
      return { ...point((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2),
        distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }
    }
    function resetTouch(event: TouchEvent) {
      cursor.current = null
      if (event.touches.length >= 2) {
        event.preventDefault()
        drag.current = null
        webkit = null
      }
      touch = fingers(event.touches)
    }
    function moveTouch(event: TouchEvent) {
      const next = fingers(event.touches)
      if (!touch || !next || drag.current) return
      event.preventDefault()
      update(touch, next)
      touch = next
    }

    // Safari on macOS uses GestureEvent with a cumulative scale.
    function gesture(event: Event) {
      event.preventDefault()
      if (touch || event.type === 'gestureend') { webkit = null; return }
      const { clientX, clientY, scale } = event as MouseEvent & { scale: number }
      const anchor = Number.isFinite(clientX) && Number.isFinite(clientY)
        ? point(clientX, clientY)
        : cursor.current ?? { x: element.clientWidth / 2, y: element.clientHeight / 2 }
      const next = { ...anchor, distance: scale }
      if (webkit && event.type === 'gesturechange') update(webkit, next)
      webkit = next
    }

    const controller = new AbortController()
    const options = { passive: false, signal: controller.signal }
    element.addEventListener('pointermove', remember, options)
    element.addEventListener('wheel', wheel, options)
    element.addEventListener('touchstart', resetTouch, options)
    element.addEventListener('touchmove', moveTouch, options)
    element.addEventListener('touchend', resetTouch, options)
    element.addEventListener('touchcancel', resetTouch, options)
    for (const name of ['gesturestart', 'gesturechange', 'gestureend']) element.addEventListener(name, gesture, options)
    return () => controller.abort()
  }, [viewport, setLayout, drag])

  return cursor
}
