import { useState } from 'react'
import { setEffects } from '../actions.ts'
import { echoTime, LIMITS, NOTES, presetOf, PRESETS, sameEffects, type Note } from '../model/effects.ts'
import { tempoOf } from '../model/grid.ts'
import type { Effects, Take } from '../model/types.ts'
import { useStore } from '../store.ts'

const STEPS = 200
const percent = (value: number) => `${Math.round(value * 100)} %`
const ms = (value: number) => `${Math.round(value * 1000)} ms`
const seconds = (value: number) => `${value.toFixed(1)} s`
const hertz = (value: number) => (value < 1000 ? `${Math.round(value)} Hz` : `${(value / 1000).toFixed(1)} kHz`)

interface SliderProps {
  name: string
  title?: string
  value: number
  limits?: readonly [number, number]
  /** Equal steps to the ear, for lengths and frequencies. */
  log?: boolean
  show: (value: number) => string
  onChange: (value: number) => void
}

function Slider({ name, title, value, limits = [0, 1], log = false, show, onChange }: SliderProps) {
  const [min, max] = limits
  const place = log ? Math.log(value / min) / Math.log(max / min) : (value - min) / (max - min)
  const valueAt = (at: number) => (log ? min * (max / min) ** at : min + at * (max - min))
  return (
    <label title={title}>
      <span>{name}</span>
      <input
        type="range"
        min={0}
        max={STEPS}
        value={Math.round(place * STEPS)}
        aria-valuetext={show(value)}
        onChange={(e) => onChange(valueAt(Number(e.target.value) / STEPS))}
      />
      <output>{show(value)}</output>
    </label>
  )
}

/** The reverb and the echo of one take. `inPart` are the takes shown beside it. */
export function EffectsPanel({ take, inPart }: { take: Take; inPart: Take[] }) {
  const song = useStore((s) => s.song!)
  const [asking, setAsking] = useState<Take[] | null>(null)
  const { effects } = take
  const { reverb, echo } = effects
  const tempo = song.grid && tempoOf(song.grid)
  const preset = presetOf(effects)
  const all = song.takes.filter((t) => !t.deleted)
  const others = all.filter((t) => t.id !== take.id)

  const change = (next: Effects) => {
    setAsking(null)
    setEffects([take.id], next)
  }
  const setReverb = (part: Partial<Effects['reverb']>) => change({ ...effects, reverb: { ...reverb, ...part } })
  const setEcho = (part: Partial<Effects['echo']>) => change({ ...effects, echo: { ...echo, ...part } })
  const choose = (value: string) => {
    const [kind, name] = [value.slice(0, 1), value.slice(1)]
    const chosen = kind === 'p' ? PRESETS[name] : others.find((t) => t.id === name)?.effects
    if (chosen) change(chosen)
  }

  const differing = (takes: Take[]) => takes.filter((t) => !sameEffects(t.effects, effects))
  const share = (takes: Take[]) => {
    setEffects(takes.map((t) => t.id), effects)
    setAsking(null)
  }
  const elsewhere = differing(all).length > differing(inPart).length

  return (
    <div className="effects" role="group" aria-label={`Effects of take ${take.number}`}>
      <header>
        <label>
          Sound{' '}
          <select
            value={preset ? `p${preset}` : ''}
            onChange={(e) => {
              choose(e.target.value)
              // Or the next Space would open the list instead of playing.
              e.target.blur()
            }}
          >
            {!preset && <option value="">Your own</option>}
            {Object.keys(PRESETS).map((name) => (
              <option key={name} value={`p${name}`}>
                {name}
              </option>
            ))}
            {others.length > 0 && (
              <optgroup label="The same as">
                {others.map((t) => (
                  <option key={t.id} value={`t${t.id}`}>
                    Take {t.number}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <span className="hint">Heard here only: the WAV files stay dry.</span>
      </header>
      <fieldset>
        <legend>Reverb</legend>
        <Slider name="Amount" value={reverb.level} show={percent} onChange={(level) => setReverb({ level })} />
        <Slider name="Length" title="Until it is no longer heard" value={reverb.decay} limits={LIMITS.decay} log show={seconds} onChange={(decay) => setReverb({ decay })} />
        <Slider name="Pre-delay" title="The wait before it starts: more keeps the words clear" value={reverb.preDelay} limits={LIMITS.preDelay} show={ms} onChange={(preDelay) => setReverb({ preDelay })} />
        <Slider name="Brightness" value={reverb.tone} limits={LIMITS.tone} log show={hertz} onChange={(tone) => setReverb({ tone })} />
        <Slider name="Low cut" title="Takes the lows out of the reverb, not out of the voice" value={reverb.lowCut} limits={LIMITS.lowCut} log show={hertz} onChange={(lowCut) => setReverb({ lowCut })} />
      </fieldset>
      <fieldset>
        <legend>Echo</legend>
        <Slider name="Amount" value={echo.level} show={percent} onChange={(level) => setEcho({ level })} />
        <label title="A note follows the tempo of the song">
          <span>Every</span>
          <select
            value={echo.note ?? ''}
            onChange={(e) => {
              const note = (e.target.value || null) as Note | null
              // By hand starts from what was heard.
              const [least, most] = LIMITS.time
              setEcho(note ? { note } : { note, time: Math.min(most, Math.max(least, echoTime(echo, tempo))) })
              e.target.blur()
            }}
          >
            {Object.keys(NOTES).map((note) => (
              <option key={note}>{note}</option>
            ))}
            <option value="">by hand</option>
          </select>
          {echo.note !== null && tempo && <output>{ms(echoTime(echo, tempo))}</output>}
        </label>
        {(echo.note === null || !tempo) && (
          <Slider name="Time" value={echo.time} limits={LIMITS.time} log show={ms} onChange={(time) => setEcho({ time })} />
        )}
        <Slider name="Repeats" title="What is left of one echo in the next" value={echo.feedback} limits={LIMITS.feedback} show={percent} onChange={(feedback) => setEcho({ feedback })} />
        <Slider name="Brightness" title="Each echo is darker than the one before" value={echo.tone} limits={LIMITS.tone} log show={hertz} onChange={(tone) => setEcho({ tone })} />
        <Slider name="Side to side" title="The echoes go left, then right" value={echo.width} show={percent} onChange={(width) => setEcho({ width })} />
      </fieldset>
      {others.length > 0 && (
        <footer>
          {asking ? (
            <>
              This replaces the effects of {differing(asking).length === 1 ? 'one other take' : `${differing(asking).length} other takes`}.
              <button onClick={() => share(asking)}>Replace them</button>
              <button onClick={() => setAsking(null)}>Leave them</button>
            </>
          ) : (
            <>
              {differing(inPart).length > 0 && <button onClick={() => setAsking(inPart)}>Use on all takes of this part</button>}
              {elsewhere && <button onClick={() => setAsking(all)}>Use on all takes of the song</button>}
              {!differing(all).length && <span className="hint">All takes of the song have these effects.</span>}
            </>
          )}
        </footer>
      )}
    </div>
  )
}
