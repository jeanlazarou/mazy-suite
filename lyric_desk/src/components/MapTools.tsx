import { useState } from 'react'
import { changeGrid, joinNext, splitHere } from '../actions.ts'
import { barStartsAt, barStartsFrom, doubleTempo, halfTempo, steadyGrid, tempoOf } from '../model/grid.ts'
import { indexOfSection } from '../model/song.ts'
import { useStore } from '../store.ts'

/** Corrections to what the analysis heard. */
export function MapTools() {
  const song = useStore((s) => s.song!)
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const { grid } = song
  const tempo = grid && tempoOf(grid)
  const index = indexOfSection(song, song.view.sectionId)
  const bpm = Number(typed)

  return (
    <div className="map-tools">
      <span className="tempo">{tempo ? `${Math.round(tempo)} BPM, ${grid.beatsPerBar} beats a bar` : 'No beat found'}</span>
      <button className="plain" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Close the tools' : 'Fix the map'}
      </button>
      {open && (
        <div className="tools">
          <fieldset>
            <legend>Bars</legend>
            <button disabled={!tempo} onClick={() => changeGrid(barStartsAt)} title="The beat being heard is the first of a bar, and the whole song follows">
              Bar starts here
            </button>
            <button disabled={!tempo} onClick={() => changeGrid(barStartsFrom)} title="The same, leaving the bars before this moment as they are">
              From here on only
            </button>
            <label>
              Beats a bar
              <select
                value={grid?.beatsPerBar ?? 4}
                disabled={!tempo}
                onChange={(e) => changeGrid((g) => ({ ...g, beatsPerBar: Number(e.target.value) }))}
              >
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </fieldset>
          <fieldset>
            <legend>Tempo</legend>
            <button disabled={!tempo} onClick={() => changeGrid(halfTempo)}>
              Half
            </button>
            <button disabled={!tempo} onClick={() => changeGrid(doubleTempo)}>
              Double
            </button>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                if (bpm < 30 || bpm > 300) return
                changeGrid((g, now) => steadyGrid(bpm, now, song.audio.duration, g.beatsPerBar))
                setTyped('')
              }}
            >
              <input
                type="text"
                inputMode="decimal"
                size={5}
                placeholder="BPM"
                aria-label="Steady tempo in beats per minute"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
              <button disabled={!(bpm >= 30 && bpm <= 300)} title="A regular beat at this tempo, with a bar starting at the moment being heard">
                Set, bar starts here
              </button>
            </form>
          </fieldset>
          <fieldset>
            <legend>Parts</legend>
            <button onClick={splitHere} title="At the bar nearest to the moment being heard">
              Cut here
            </button>
            <button disabled={index < 0 || index + 1 >= song.sections.length} onClick={() => joinNext(song.sections[index].id)}>
              Join with the next
            </button>
            <span className="hint">Drag the edges between parts to move them.</span>
          </fieldset>
        </div>
      )}
    </div>
  )
}
