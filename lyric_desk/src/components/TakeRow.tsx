import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { addVoice, cutTake, deleteTakes, MIN_LOOP, saveTake, seek, toggleAudition } from '../actions.ts'
import { drawWaveform } from '../audio/waveform.ts'
import { soundBuffer } from '../audio/sounds.ts'
import { cutsOf, originOf, soundOf, wordsChanged } from '../model/takes.ts'
import type { Loop, Take } from '../model/types.ts'
import { changeTake, cutOut, keepStretch, putBack } from '../record.ts'
import { useStore } from '../store.ts'
import { EffectsPanel } from './EffectsPanel.tsx'
import { clock } from './format.ts'
import { startDrag, useCanvas, usePlayhead } from './hooks.ts'
import { PickVoice } from './PickVoice.tsx'

const NUDGE_S = 0.01
/** A click of the mouth is this short. */
const MIN_CUT = 0.02

/** To the tenth of a second: cuts are short. */
const tenths = (time: number) => `${clock(time)}.${Math.floor((time % 1) * 10)}`

/** One take. `view` is the stretch of song all the rows show, so they line up; `others` are those rows. */
export function TakeRow({ take, view, others }: { take: Take; view: Loop; others: Take[] }) {
  const song = useStore((s) => s.song!)
  const heard = useStore((s) => s.audition?.takeId === take.id)
  const playing = useStore((s) => s.playing)
  const [buffer, setBuffer] = useState<AudioBuffer | null | undefined>(undefined)
  const [more, setMore] = useState(false)
  const [tuning, setTuning] = useState(false)
  const [drawn, setDrawn] = useState<(Loop & { cut: boolean }) | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const playhead = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let mine = true
    void soundBuffer(take.sound.id).then((found) => mine && setBuffer(found))
    return () => {
      mine = false
    }
  }, [take.sound.id])

  const sound = soundOf(take)
  const length = view.end - view.start
  const percent = (time: number) => `${(100 * (time - view.start)) / length}%`
  const canvas = useCanvas((ctx, colour) => {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    if (!buffer) return
    // Its own stretch only: the recording may be that of a take cut in two.
    const x = (time: number) => ((time - view.start) / length) * ctx.canvas.width
    ctx.save()
    ctx.beginPath()
    ctx.rect(x(sound.start), 0, x(sound.end) - x(sound.start), ctx.canvas.height)
    ctx.clip()
    drawWaveform(ctx, buffer, view.start - originOf(take), view.end - originOf(take), colour('--wave'))
    ctx.restore()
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
    const cut = event.shiftKey
    let stretch: Loop | null = null
    startDrag(event, {
      onMove: (clientX) => {
        const [a, b] = [start, timeAt(clientX)].sort((p, q) => p - q)
        stretch = { start: a, end: b }
        setDrawn({ ...stretch, cut })
      },
      onEnd: (moved) => {
        setDrawn(null)
        if (moved && stretch && cut) {
          if (stretch.end - stretch.start >= MIN_CUT) cutOut(take.id, stretch)
        } else if (moved && stretch && stretch.end - stretch.start >= MIN_LOOP) keepStretch(take.id, stretch)
        else if (!moved) {
          if (!(heard && playing)) toggleAudition(take)
          seek(start)
        }
      },
    })
  }

  const listening = heard && playing
  const kept = drawn && !drawn.cut ? drawn : take.keep
  const cuts = cutsOf(take)
  const place = (loop: Loop) => ({ left: percent(loop.start), width: `${(100 * (loop.end - loop.start)) / length}%` })
  const changed = wordsChanged(song, take)
  const name = `take ${take.number}`

  return (
    <li className={`take${take.keep ? ' kept' : ''}`}>
      <b title={new Date(take.createdAt).toLocaleString()}>{take.number}</b>
      <button onClick={() => toggleAudition(take)} aria-label={`${listening ? 'Stop' : 'Play'} ${name}`}>
        {listening ? 'Stop' : 'Play'}
      </button>
      <div className="take-wave" ref={area} onPointerDown={chooseStretch} title="Drag to keep only a stretch; Shift+drag to silence one; click to listen from there">
        <canvas ref={canvas} />
        <div className="take-range" style={place(take.range)} />
        {kept && <div className="take-keep" style={place(kept)} />}
        {[...cuts, ...(drawn?.cut ? [drawn] : [])].map((cut, i) => (
          <div key={i} className="take-cut" style={place(cut)} />
        ))}
        {(listening || more) && <div className="playhead" ref={playhead} />}
        {buffer === null && <span className="hint">The sound of this take is missing.</span>}
      </div>
      <button aria-pressed={take.keep !== null} onClick={() => keepStretch(take.id, take.keep ? null : take.range)} aria-label={`Keep ${name}`}>
        {take.keep ? 'Kept' : 'Keep'}
      </button>
      <button aria-expanded={tuning} onClick={() => setTuning(!tuning)} aria-label={`Effects of ${name}`}>
        Effects
      </button>
      <button className="plain" onClick={() => deleteTakes([take.id])} aria-label={`Delete ${name}`}>
        Delete
      </button>
      <button className="plain" aria-expanded={more} onClick={() => setMore(!more)} aria-label={`More for ${name}`}>
        {more ? 'Less' : 'More'}
      </button>
      {tuning && <EffectsPanel take={take} inPart={others} />}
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
          <button onClick={() => cutTake(take)} title="At the moment being heard. Each half then has its own effects">
            Cut in two here
          </button>
          <button onClick={() => void saveTake(take)} title="Starts at the song's zero, to line up in a DAW">
            Save WAV
          </button>
          <PickVoice
            label="Replace…"
            title="With the same take cleaned elsewhere: a WAV that starts at the song's zero, as Save WAV makes"
            onPick={(file) => void addVoice(file, take)}
          />
          {cuts.length > 0 && (
            <span className="take-cuts">
              Silenced:{' '}
              {cuts.map((cut, i) => (
                <span key={i}>
                  {tenths(cut.start)}–{tenths(cut.end)} <button onClick={() => putBack(take.id, i)}>Put back</button>
                </span>
              ))}
            </span>
          )}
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
