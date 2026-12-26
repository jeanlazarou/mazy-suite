import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { endCapture, goTo, loopStretch, MIN_LOOP, seek, soundingLoop, toBeat } from '../actions.ts'
import { drawWaveform } from '../audio/waveform.ts'
import { beatPlaces } from '../model/grid.ts'
import { changeScrap, indexOfSection, placeLine, sectionEnd } from '../model/song.ts'
import type { Loop } from '../model/types.ts'
import { edit, endEdit, useStore } from '../store.ts'
import { moment } from './format.ts'
import { startDrag, useCanvas, usePlayhead } from './hooks.ts'

/** Where words are caught: it opens at the moment it will be pinned to. */
function CaptureField({ left, when }: { left: string; when: string }) {
  const [text, setText] = useState('')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.focus(), [])
  return (
    <div className="capture" style={{ left }}>
      <label>
        <span>{when}</span>
        <input
          ref={field}
          value={text}
          placeholder="Words"
          aria-label={`Words caught at ${when}`}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) endCapture(text, e.shiftKey)
            if (e.key === 'Escape') endCapture('', false)
          }}
          onBlur={() => endCapture(text, false)}
        />
      </label>
    </div>
  )
}

/** The part being worked on, close up: its bars, the scraps pinned on it and its lines. */
export function PartView() {
  const song = useStore((s) => s.song!)
  const buffer = useStore((s) => s.buffer)
  const capture = useStore((s) => s.capture)
  const audition = useStore((s) => s.audition)
  const recording = useStore((s) => s.recording)
  const [drawn, setDrawn] = useState<Loop | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const playhead = useRef<HTMLDivElement>(null)

  const { grid, view } = song
  const index = Math.max(0, indexOfSection(song, view.sectionId))
  const section = song.sections[index]
  const partEnd = sectionEnd(song, index)
  // A little of what comes before and after, to hear where lines run over.
  const margin = Math.min(2, (partEnd - section.start) / 8)
  const from = Math.max(0, section.start - margin)
  const to = Math.min(song.audio.duration, partEnd + margin)
  const percent = (time: number) => `${(100 * (time - from)) / (to - from)}%`
  const shown = (time: number) => time >= from && time <= to
  const timeAt = (clientX: number) => {
    const box = area.current!.getBoundingClientRect()
    return Math.min(to, Math.max(from, from + ((clientX - box.left) / box.width) * (to - from)))
  }

  usePlayhead((position) => {
    if (!playhead.current) return
    playhead.current.style.left = percent(position)
    playhead.current.hidden = !shown(position)
  })
  const canvas = useCanvas((ctx, colour) => {
    const { width, height } = ctx.canvas
    const x = (time: number) => ((time - from) / (to - from)) * width
    ctx.clearRect(0, 0, width, height)
    if (buffer) drawWaveform(ctx, buffer, from, to, colour('--wave'))
    ctx.fillStyle = colour('--outside')
    ctx.fillRect(0, 0, x(section.start), height)
    ctx.fillRect(x(partEnd), 0, width - x(partEnd), height)
    if (!grid) return
    const places = beatPlaces(grid)
    grid.beats.forEach((beat, i) => {
      if (!shown(beat)) return
      ctx.fillStyle = colour(places[i] === 0 ? '--bar-line' : '--beat-line')
      ctx.fillRect(Math.round(x(beat)), 0, places[i] === 0 ? Math.max(1, devicePixelRatio) : 1, height)
    })
  })

  const drawLoop = (event: PointerEvent) => {
    const start = timeAt(event.clientX)
    let stretch: Loop | null = null
    startDrag(event, {
      onMove: (clientX, e) => {
        const [a, b] = [start, timeAt(clientX)].sort((p, q) => p - q)
        stretch = { start: toBeat(a, e.altKey), end: toBeat(b, e.altKey) }
        setDrawn(stretch)
      },
      onEnd: (moved) => {
        setDrawn(null)
        if (!moved) goTo(start)
        else if (stretch && stretch.end - stretch.start >= MIN_LOOP) loopStretch(stretch)
      },
    })
  }

  /** Drags something pinned to the song; a plain click goes to its moment. */
  const dragPinned = (event: PointerEvent, time: number, place: (time: number) => void) => {
    event.stopPropagation()
    const grab = timeAt(event.clientX) - time
    startDrag(event, {
      onMove: (clientX, e) => place(toBeat(timeAt(clientX) - grab, !e.shiftKey)),
      onEnd: (moved) => (moved ? endEdit() : goTo(time)),
    })
  }

  const loop = drawn ?? soundingLoop(song, audition)
  const bars = grid ? grid.beats.filter((beat, i) => beatPlaces(grid)[i] === 0 && beat >= from - 0.01 && beat < to) : []
  const everyBar = Math.max(1, Math.ceil(bars.length / 24))
  const placed = section.lines
    .filter((line) => line.at !== null && line.text.trim())
    .map((line) => ({ line, start: section.start + line.at! }))
    .sort((a, b) => a.start - b.start)

  return (
    <section className={`part${recording ? ` recording ${recording.phase}` : ''}`} aria-label="The part being worked on">
      <div className="part-area" ref={area}>
        <div className="part-bars">
          {bars.map((time, i) => i % everyBar === 0 && <span key={time} style={{ left: percent(time) }}>{moment(grid, time).split('.')[0]}</span>)}
        </div>
        <div className="part-pins">
          {song.scraps.map(
            (scrap) =>
              scrap.at !== null &&
              shown(scrap.at) && (
                <button
                  key={scrap.id}
                  className="pin"
                  style={{ left: percent(scrap.at) }}
                  title={`${scrap.text}: drag to move it, with Shift to follow the beats`}
                  onPointerDown={(event) => dragPinned(event, scrap.at!, (at) => edit((s) => changeScrap(s, scrap.id, { at }), `pin ${scrap.id}`))}
                >
                  {scrap.text}
                </button>
              )
          )}
        </div>
        <div className="part-wave" onPointerDown={drawLoop}>
          <canvas ref={canvas} />
          {loop && loop.end > from && loop.start < to && (
            <div
              className={`loop-shade${view.loop || drawn ? ' drawn' : ''}`}
              style={{ left: percent(Math.max(from, loop.start)), width: `${(100 * (Math.min(to, loop.end) - Math.max(from, loop.start))) / (to - from)}%` }}
            />
          )}
        </div>
        <div className="part-lines">
          {placed.map(({ line, start }, i) => {
            const next = placed[i + 1]?.start ?? partEnd
            return (
              <button
                key={line.id}
                className="placed"
                style={{ left: percent(start), width: `${(100 * Math.max(0, next - start)) / (to - from)}%` }}
                title={`${line.text}: drag to move its start, with Shift to follow the beats`}
                onPointerDown={(event) => dragPinned(event, start, (time) => edit((s) => placeLine(s, section.id, line.id, time), `place ${line.id}`))}
              >
                {line.text}
              </button>
            )
          })}
        </div>
        <div className="playhead" ref={playhead} />
        {capture && (
          <CaptureField
            key={capture.at}
            when={moment(grid, capture.at)}
            left={`clamp(0px, ${percent(Math.min(to, Math.max(from, capture.at)))}, calc(100% - 20rem))`}
          />
        )}
      </div>
      {view.loop && (
        <p className="part-note">
          Looping a stretch of this part.{' '}
          <button
            className="plain"
            onClick={() => {
              loopStretch(null)
              if (!shown(view.position)) seek(section.start)
            }}
          >
            Loop the whole part
          </button>
        </p>
      )}
    </section>
  )
}
