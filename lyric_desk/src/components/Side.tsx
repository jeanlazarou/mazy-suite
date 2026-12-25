import { useState } from 'react'
import { addScrap, scrapToLine } from '../model/song.ts'
import { edit, endEdit, useStore } from '../store.ts'
import { ScrapNote } from './ScrapNote.tsx'

/** What stays in sight whatever the part: the theme, and the loose scraps. */
export function Side() {
  const notes = useStore((s) => s.song!.notes)
  const scraps = useStore((s) => s.song!.scraps)
  const sectionId = useStore((s) => s.song!.view.sectionId)
  const [text, setText] = useState('')

  return (
    <aside className="side">
      <label className="notes">
        <span>Theme and notes</span>
        <textarea
          value={notes}
          placeholder="The scene, the characters, a first sentence, what to avoid…"
          onChange={(e) => edit((song) => ({ ...song, notes: e.target.value }), 'notes')}
          onBlur={endEdit}
        />
      </label>
      <section aria-label="Loose scraps">
        <h2>Loose scraps</h2>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (text.trim()) edit((song) => addScrap(song, text.trim(), null))
            setText('')
          }}
        >
          <input value={text} placeholder="Words for somewhere in this song" aria-label="New loose scrap" onChange={(e) => setText(e.target.value)} />
        </form>
        <ul>
          {scraps
            .filter((s) => s.at === null)
            .map((scrap) => (
              <ScrapNote
                key={scrap.id}
                scrap={scrap}
                onUse={() => edit((song) => (sectionId && scrapToLine(song, scrap.id, sectionId)?.song) || song)}
              />
            ))}
        </ul>
      </section>
    </aside>
  )
}
