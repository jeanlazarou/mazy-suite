import { useEffect, useRef } from 'react'
import { recorder } from '../audio/recorder.ts'

const CLIP_SHOWN_MS = 2000

/** The microphone's level on one side, from -60 dB up, red for a while after it clipped. */
export function Level({ side }: { side: 0 | 1 }) {
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    let frame = requestAnimationFrame(function tick() {
      if (bar.current) {
        const db = 20 * Math.log10(recorder.levels[side] + 1e-6)
        bar.current.style.width = `${Math.max(0, Math.min(100, (100 * (db + 60)) / 60))}%`
        const clipped = performance.now() - recorder.clippedAt[side] < CLIP_SHOWN_MS
        bar.current.parentElement!.classList.toggle('clipped', clipped)
      }
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [side])
  return (
    <span className="level">
      <i ref={bar} />
      <em>Too loud: turn the microphone down</em>
    </span>
  )
}
