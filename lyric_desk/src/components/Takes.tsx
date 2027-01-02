import { useState } from 'react'
import { addVoice, bringBack, deleteTakes, emptyDeleted, saveFile, saveKept, setEffectsOn, setMusic, setVoice, setVoiceVolume } from '../actions.ts'
import { heldSounds } from '../audio/sounds.ts'
import { sectionEnd, sectionTitle } from '../model/song.ts'
import { homeOf, soundOf, takesOf, unfiledTakes, withinPart } from '../model/takes.ts'
import type { Loop } from '../model/types.ts'
import { useStore } from '../store.ts'
import { PickVoice } from './PickVoice.tsx'
import { TakeRow } from './TakeRow.tsx'

function Deleted() {
  const song = useStore((s) => s.song!)
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const deleted = song.takes.filter((t) => t.deleted)
  if (!deleted.length) return null
  // What emptying would free: the halves of a cut take still play its sound.
  const played = new Set(song.takes.filter((t) => !t.deleted).map((t) => t.sound.id))
  const freed = new Set(deleted.map((t) => t.sound.id).filter((id) => !played.has(id)))
  const bytes = [...freed].reduce((sum, id) => sum + (heldSounds().get(id)?.size ?? 0), 0)
  return (
    <div className="deleted">
      <p>
        {deleted.length === 1 ? '1 deleted take' : `${deleted.length} deleted takes`} in this song{bytes > 0 && `, ${(bytes / 1e6).toFixed(1)} MB`}.{' '}
        <button className="plain" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Show'}
        </button>
      </p>
      {open && (
        <>
          <ul>
            {deleted.map((take) => (
              <li key={take.id}>
                Take {take.number}, {sectionTitle(song, homeOf(song, take))}
                {take.words[0] && `: ${take.words[0]}`} <button onClick={() => bringBack(take.id)}>Bring back</button>
              </li>
            ))}
          </ul>
          {asking ? (
            <p>
              {bytes > 0 ? 'Their sound' : 'They'} cannot be recovered afterwards.{' '}
              <button
                className="danger"
                onClick={() => {
                  emptyDeleted()
                  setAsking(false)
                }}
              >
                Empty for good
              </button>{' '}
              <button onClick={() => setAsking(false)}>Leave them</button>
            </p>
          ) : (
            <button onClick={() => setAsking(true)}>Empty…</button>
          )}
        </>
      )}
    </div>
  )
}

const AddVoice = () => (
  <PickVoice label="Add a WAV…" title="A voice recorded or cleaned elsewhere, starting at the song's zero" onPick={(file) => void addVoice(file)} />
)

/** The recordings over the selected part. */
export function Takes({ index }: { index: number }) {
  const song = useStore((s) => s.song!)
  const voiceOn = useStore((s) => s.voiceOn)
  const voiceVolume = useStore((s) => s.voiceVolume)
  const effectsOn = useStore((s) => s.effectsOn)
  const musicOn = useStore((s) => s.musicOn)
  const takes = takesOf(song, index)
  // Not the ones only passing through, which belong to another part.
  const unkept = takes.filter((t) => !t.keep && homeOf(song, t) === index)
  const unfiled = unfiledTakes(song)
  if (!song.takes.length) {
    return (
      <p className="takes-hint hint">
        Press R to sing over this part. Each time round the loop becomes a take. <AddVoice />
      </p>
    )
  }

  // One scale for all the rows: the part, and whatever runs over its edges.
  const view: Loop = { start: song.sections[index].start, end: sectionEnd(song, index) }
  for (const take of takes) {
    const sound = withinPart(song, index, soundOf(take))
    view.start = Math.max(0, Math.min(view.start, sound.start))
    view.end = Math.max(view.end, sound.end)
  }

  return (
    <section className="takes" aria-label="Takes">
      <header>
        <h2>Takes</h2>
        <button aria-pressed={voiceOn} onClick={() => setVoice(!voiceOn)} title="Kept takes are heard with the song (V)">
          Voice
        </button>
        <label className="volume">
          <span>Voice volume</span>
          <input type="range" min={0} max={2} step={0.01} value={voiceVolume} onChange={(e) => setVoiceVolume(Number(e.target.value))} />
        </label>
        <button aria-pressed={effectsOn} onClick={() => setEffectsOn(!effectsOn)} title="Off to hear the takes as recorded (E). Each take has its own, under its Effects button">
          Effects
        </button>
        <button aria-pressed={!musicOn} onClick={() => setMusic(!musicOn)} title="Mutes the instrumental">
          Voice alone
        </button>
        {song.takes.some((t) => t.keep && !t.deleted) && (
          <button onClick={() => void saveKept()} title="All the kept takes of the song in one WAV, as heard but without effects, starting at the song's zero">
            Save voice
          </button>
        )}
        <AddVoice />
        {unkept.length > 1 && (
          <button className="plain" onClick={() => deleteTakes(unkept.map((t) => t.id))}>
            Delete the {unkept.length} not kept
          </button>
        )}
      </header>
      {takes.length ? (
        <ul>
          {[...takes].reverse().map((take) => (
            <TakeRow key={take.id} take={take} view={view} others={takes} />
          ))}
        </ul>
      ) : (
        <p className="hint">None over this part yet. Press R to sing one.</p>
      )}
      {unfiled > 0 && (
        <p className="unfiled">
          {unfiled === 1 ? '1 take of this song is' : `${unfiled} takes of this song are`} in this browser only.{' '}
          <button className="plain" onClick={() => void saveFile()}>
            Save file
          </button>
        </p>
      )}
      <Deleted />
    </section>
  )
}
