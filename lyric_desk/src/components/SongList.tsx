import { useRef, useState } from 'react'
import { addFiles, openSong, removeSong } from '../actions.ts'
import { progressOf } from '../model/song.ts'
import { unfiledTakes } from '../model/takes.ts'
import type { Song } from '../model/types.ts'
import { useStore } from '../store.ts'
import { ago, clock } from './format.ts'

function fileState(song: Song) {
  const takes = unfiledTakes(song)
  const count = takes === 1 ? '1 take' : `${takes} takes`
  if (song.filedAt === null) return takes ? `only in this browser, with ${count}` : 'only in this browser'
  if (takes) return `${count} since saved as a file`
  return song.updatedAt > song.filedAt ? 'changed since saved as a file' : 'saved as a file'
}

function SongRow({ song }: { song: Song }) {
  const [asking, setAsking] = useState(false)
  const lines = new Set(song.sections.flatMap((s) => s.lines.filter((l) => l.text.trim()).map((l) => l.id))).size
  const words = [
    lines && `${lines} ${lines === 1 ? 'line' : 'lines'}`,
    song.scraps.length && `${song.scraps.length} ${song.scraps.length === 1 ? 'scrap' : 'scraps'}`,
  ].filter(Boolean)

  return (
    <li className="song-row">
      <button className="song-open" onClick={() => void openSong(song.id)}>
        <strong>{song.title || 'Untitled'}</strong>
        <span className="song-facts">
          {clock(song.audio.duration)} · {words.join(', ') || 'no words yet'} · {ago(song.updatedAt)} · {fileState(song)}
        </span>
        <span className="song-parts" aria-hidden="true">
          {song.sections.map((section, i) => (
            <i
              key={section.id}
              className={`has-${progressOf(song, i)}`}
              style={{ flexGrow: (song.sections[i + 1]?.start ?? song.audio.duration) - section.start }}
            />
          ))}
        </span>
      </button>
      {asking ? (
        <span className="song-delete">
          Delete this song and its words?
          <button className="danger" onClick={() => void removeSong(song.id)}>
            Delete
          </button>
          <button onClick={() => setAsking(false)}>Keep</button>
        </span>
      ) : (
        <button className="plain" onClick={() => setAsking(true)} aria-label={`Delete ${song.title}`}>
          Delete
        </button>
      )}
    </li>
  )
}

export function SongList() {
  const songs = useStore((s) => s.songs)
  const picker = useRef<HTMLInputElement>(null)
  if (!songs) return null

  return (
    <main className="songs">
      <header>
        <h1>Lyric Desk</h1>
        <span className="version">v{__APP_VERSION__}</span>
      </header>
      <section className="drop-here">
        <p>
          <strong>Drop an instrumental here</strong> to start writing on it. Several files make several songs, and a{' '}
          <code>.desk</code> file brings a saved song back.
        </p>
        <button className="primary" onClick={() => picker.current?.click()}>
          Choose files
        </button>
        <input
          ref={picker}
          type="file"
          accept="audio/*,.desk"
          multiple
          hidden
          onChange={(event) => {
            const files = [...(event.target.files ?? [])]
            event.target.value = ''
            if (files.length) void addFiles(files)
          }}
        />
      </section>
      {songs.length > 0 && (
        <>
          <ul className="song-list">
            {songs.map((song) => (
              <SongRow key={song.id} song={song} />
            ))}
          </ul>
          <p className="hint">
            Songs are kept in this browser only, and clearing its site data deletes them. Save the ones you care about as
            files.
          </p>
        </>
      )}
    </main>
  )
}
