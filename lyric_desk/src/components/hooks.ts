import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { player } from '../audio/player.ts'

/** Calls back with the playing position, on every frame where it moved. */
export function usePlayhead(onMove: (position: number) => void) {
  const latest = useRef(onMove)
  useLayoutEffect(() => {
    latest.current = onMove
    onMove(player.position)
  })
  useEffect(() => {
    let last = NaN
    let frame = requestAnimationFrame(function tick() {
      const { position } = player
      if (position !== last) latest.current(position)
      last = position
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
}

/** A value worked out from the position, redrawing only when the value changes. */
export function useAtPlayhead<T extends string | number | null>(read: (position: number) => T): T {
  const [value, setValue] = useState(() => read(player.position))
  usePlayhead((position) => setValue(read(position)))
  return value
}

/** Draws a canvas at the screen's own resolution, again whenever its size or the colours change. */
export function useCanvas(draw: (ctx: CanvasRenderingContext2D, colour: (name: string) => string) => void): RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null)
  const latest = useRef(draw)
  const paint = useRef(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = Math.round(canvas.clientWidth * devicePixelRatio)
    canvas.height = Math.round(canvas.clientHeight * devicePixelRatio)
    const style = getComputedStyle(canvas)
    if (canvas.width) latest.current(ctx, (name) => style.getPropertyValue(name))
  })
  useLayoutEffect(() => {
    latest.current = draw
    paint.current()
  })
  useEffect(() => {
    const repaint = () => paint.current()
    const observer = new ResizeObserver(repaint)
    observer.observe(ref.current!)
    const dark = matchMedia('(prefers-color-scheme: dark)')
    dark.addEventListener('change', repaint)
    return () => {
      observer.disconnect()
      dark.removeEventListener('change', repaint)
    }
  }, [])
  return ref
}

interface Drag {
  onMove: (clientX: number, event: globalThis.PointerEvent) => void
  /** `moved` is false for a plain click. */
  onEnd?: (moved: boolean, event: globalThis.PointerEvent) => void
}

/** Follows the pointer from a press until its release, wherever it goes. */
export function startDrag(event: PointerEvent, { onMove, onEnd }: Drag) {
  if (event.button !== 0) return
  const from = event.clientX
  let moved = false
  const move = (e: globalThis.PointerEvent) => {
    if (!moved && Math.abs(e.clientX - from) < 4) return
    moved = true
    onMove(e.clientX, e)
  }
  const stop = (e: globalThis.PointerEvent) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
    onEnd?.(moved, e)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
  window.addEventListener('pointercancel', stop)
}
