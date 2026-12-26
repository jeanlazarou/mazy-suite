import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { deleteTakes, MIN_LOOP, saveTake, seek, toggleAudition } from '../actions.ts'
import { drawWaveform } from '../audio/waveform.ts'
import { soundBuffer } from '../audio/sounds.ts'
import { soundOf, wordsChanged } from '../model/takes.ts'
import type { Loop, Take } from '../model/types.ts'
import { changeTake, keepStretch } from '../record.ts'
import { useStore } from '../store.ts'
import { startDrag, useCanvas, usePlayhead } from './hooks.ts'

const NUDGE_S = 0.01

/** One take. `view` is the stretch of song all the rows show, so they line up. */
export function TakeRow({ take, view }: { take: Take; view: Loop }) {
  const song = useStore((s) => s.song!)
  const heard = useStore((s) => s.audition?.takeId === take.id)
  const playing = useStore((s) => s.playing)
  const [buffer, setBuffer] = useState<AudioBuffer | null | undefined>(undefined)
  const [more, setMore] = useState(false)
  const [drawn, setDrawn] = useState<Loop | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const playhead = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let mine = true
    void soundBuffer(take.id).then((found) => mine && setBuffer(found))
    return () => {
      mine = false
    }
  }, [take.id])

  const sound = soundOf(take)
  const length = view.end - view.start
  const percent = (time: number) => `${(100 * (time - view.start)) / length}%`
  const canvas = useCanvas((ctx, colour) => {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    if (buffer) drawWaveform(ctx, buffer, view.start - sound.start, view.end - sound.start, colour('--wave'))
  })
  usePlayhead((position) => {
    if (playhead.current) playhead.current.style.left = percent(position)
  })

  const timeAt = (clientX: number) => {
    const box = area.current!.getBoundingClientRect()
    const time = view.start + ((clientX - box.left) / box.width) * length
    return Math.min(sound.end, Math.max(sound.start, time))
  }
  const chooseStretch = (event: PointerEvent) => {
    const start = timeAt(event.clientX)
    let stretch: Loop | null = null
    startDrag(event, {
      onMove: (clientX) => {
        const [a, b] = [start, timeAt(clientX)].sort((p, q) => p - q)
        stretch = { start: a, end: b }
        setDrawn(stretch)
      },
      onEnd: (moved) => {
        setDrawn(null)
        if (moved && stretch && stretch.end - stretch.start >= MIN_LOOP) keepStretch(take.id, stretch)
        else if (!moved) {
          if (!(heard && playing)) toggleAudition(take)
          seek(start)
        }
      },
    })
  }

  const listening = heard && playing
  const kept = drawn ?? take.keep
  const changed = wordsChanged(song, take)
  const name = `take ${take.number}`

  return (
    <li className={`take${take.keep ? ' kept' : ''}`}>
      <b title={new Date(take.createdAt).toLocaleString()}>{take.number}</b>
      <button onClick={() => toggleAudition(take)} aria-label={`${listening ? 'Stop' : 'Play'} ${name}`}>
        {listening ? 'Stop' : 'Play'}
      </button>
      <div className="take-wave" ref={area} onPointerDown={chooseStretch} title="Drag to keep only a stretch; click to listen from there">
        <canvas ref={canvas} />
        <div className="take-range" style={{ left: percent(take.range.start), width: `${(100 * (take.range.end - take.range.start)) / length}%` }} />
        {kept && <div className="take-keep" style={{ left: percent(kept.start), width: `${(100 * (kept.end - kept.start)) / length}%` }} />}
        {listening && <div className="playhead" ref={playhead} />}
        {buffer === null && <span className="hint">The sound of this take is missing.</span>}
      </div>
      <button aria-pressed={take.keep !== null} onClick={() => keepStretch(take.id, take.keep ? null : take.range)} aria-label={`Keep ${name}`}>
        {take.keep ? 'Kept' : 'Keep'}
      </button>
      <button className="plain" onClick={() => deleteTakes([take.id])} aria-label={`Delete ${name}`}>
        Delete
      </button>
      <button className="plain" aria-expanded={more} onClick={() => setMore(!more)} aria-label={`More for ${name}`}>
        {more ? 'Less' : 'More'}
      </button>
      {(changed || !take.measured) && !more && (
        <p className="take-notes">{[changed && 'The words have changed since.', !take.measured && 'Delay not measured.'].filter(Boolean).join(' ')}</p>
      )}
      {more && (
        <div className="take-more">
          <span>
            Timing{' '}
            <button onClick={() => changeTake(take.id, (t) => ({ nudge: t.nudge - NUDGE_S }))}>Earlier</button>{' '}
            <button onClick={() => changeTake(take.id, (t) => ({ nudge: t.nudge + NUDGE_S }))}>Later</button>{' '}
            {Math.round(take.nudge * 1000) !== 0 && `${take.nudge > 0 ? '+' : '−'}${Math.abs(Math.round(take.nudge * 1000))} ms`}
          </span>
          <button onClick={() => void saveTake(take)} title="Starts at the song's zero, to line up in a DAW">
            Save WAV
          </button>
          {!take.measured && <p>The recording delay was not measured, so this take may be off the beat. Move it here.</p>}
          <div className="sung-words">
            {changed ? 'The words have changed since. Sung with:' : 'Sung with these words:'}
            <blockquote>{take.words.length ? take.words.map((line, i) => <p key={i}>{line}</p>) : 'no words yet'}</blockquote>
          </div>
        </div>
      )}
    </li>
  )
}
