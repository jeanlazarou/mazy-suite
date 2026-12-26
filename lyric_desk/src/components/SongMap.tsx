import { useRef, type PointerEvent } from 'react'
import { dragSectionStart, dropSectionStart, goTo, selectSection, soundingLoop } from '../actions.ts'
import { drawWaveform } from '../audio/waveform.ts'
import { progressOf, sectionEnd, sectionIndexAt, sectionTitle, sharing } from '../model/song.ts'
import { useStore } from '../store.ts'
import { clock, hueOf } from './format.ts'
import { startDrag, useCanvas, usePlayhead } from './hooks.ts'

const PROGRESS = { empty: 'nothing yet', scraps: 'scraps', words: 'words', sung: 'sung' }

/** The whole song: its parts, how far each one has got, and its waveform. */
export function SongMap() {
  const song = useStore((s) => s.song!)
  const buffer = useStore((s) => s.buffer)
  const audition = useStore((s) => s.audition)
  const { duration } = song.audio
  const lane = useRef<HTMLDivElement>(null)
  const playhead = useRef<HTMLDivElement>(null)
  const percent = (time: number) => `${(100 * time) / duration}%`

  usePlayhead((position) => {
    if (playhead.current) playhead.current.style.left = percent(position)
  })
  const canvas = useCanvas((ctx, colour) => {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    if (buffer) drawWaveform(ctx, buffer, 0, duration, colour('--wave'))
  })

  const timeAt = (clientX: number) => {
    const box = lane.current!.getBoundingClientRect()
    return ((clientX - box.left) / box.width) * duration
  }
  const grabEdge = (event: PointerEvent, id: string) => {
    event.stopPropagation()
    startDrag(event, {
      onMove: (x, e) => dragSectionStart(id, timeAt(x), e.altKey),
      onEnd: (moved) => moved && dropSectionStart(),
    })
  }
  const loop = soundingLoop(song, audition)

  return (
    <section className="map" aria-label="Song map">
      <div className="map-parts" ref={lane}>
        {song.sections.map((section, i) => {
          const progress = progressOf(song, i)
          const end = sectionEnd(song, i)
          const places = sharing(song, section.id).length
          return (
            <div key={section.id} className="map-slot" style={{ left: percent(section.start), width: percent(end - section.start) }}>
              <button
                className={`map-part has-${progress}`}
                style={{ '--hue': hueOf(section.letter) } as React.CSSProperties}
                aria-pressed={section.id === song.view.sectionId}
                onClick={() => selectSection(section.id)}
                title={`${sectionTitle(song, i)}, ${clock(section.start)} to ${clock(end)}: ${PROGRESS[progress]}${places ? `, words sung ${places} times` : ''}`}
              >
                {section.letter && <b>{section.letter}</b>}
                <span>{section.name}</span>
                {places > 0 && <small>×{places}</small>}
              </button>
              {i > 0 && (
                <span
                  className="map-edge"
                  title="Drag to move this edge; hold Alt to leave the bars"
                  onPointerDown={(event) => grabEdge(event, section.id)}
                />
              )}
            </div>
          )
        })}
      </div>
      <div
        className="map-wave"
        onPointerDown={(event) => {
          const time = timeAt(event.clientX)
          startDrag(event, {
            onMove: () => {},
            onEnd: () => {
              const { id } = song.sections[sectionIndexAt(song, time)]
              if (id !== song.view.sectionId) selectSection(id)
              goTo(time)
            },
          })
        }}
      >
        <canvas ref={canvas} />
        {loop && <div className="loop-shade" style={{ left: percent(loop.start), width: percent(loop.end - loop.start) }} />}
        {song.scraps.map((s) => s.at !== null && <i key={s.id} className="scrap-tick" style={{ left: percent(s.at) }} title={s.text} />)}
        <div className="playhead" ref={playhead} />
      </div>
    </section>
  )
}
