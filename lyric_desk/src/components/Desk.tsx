import { useRef } from 'react'
import { addFiles, saveFile, setClick, setVolume, showSongs, toggleLooping, togglePlay, toggleRecording } from '../actions.ts'
import { sectionIndexAt } from '../model/song.ts'
import { player } from '../audio/player.ts'
import { recorder } from '../audio/recorder.ts'
import { edit, setView, useStore } from '../store.ts'
import { clock, moment } from './format.ts'
import { useAtPlayhead, usePlayhead } from './hooks.ts'
import { Level } from './Level.tsx'
import { MapTools } from './MapTools.tsx'
import { PartView } from './PartView.tsx'
import { Side } from './Side.tsx'
import { SongMap } from './SongMap.tsx'
import { Words } from './Words.tsx'

function Position() {
  const grid = useStore((s) => s.song!.grid)
  const text = useAtPlayhead((position) => `${moment(grid, position)}|${clock(position)}`)
  const [bar, time] = text.split('|')
  return (
    <span className="position" title="Bar and beat, and time">
      <b>{bar}</b> {grid && time}
    </span>
  )
}

/** With the loop off, the words shown follow the song, unless some are being typed. */
function useFollow() {
  usePlayhead((position) => {
    const { song, capture } = useStore.getState()
    if (!song || !player.playing || song.view.looping || capture) return
    if (document.activeElement && document.activeElement !== document.body) return
    const { id } = song.sections[sectionIndexAt(song, position)]
    if (id !== song.view.sectionId) setView({ sectionId: id, loop: null })
  })
}

function MissingAudio() {
  const name = useStore((s) => s.song!.audio.name)
  const picker = useRef<HTMLInputElement>(null)
  return (
    <div className="missing">
      <p>
        A saved song doesn't contain its instrumental. Drop <strong>{name}</strong> here to hear it. You can write
        without it.
      </p>
      <button onClick={() => picker.current?.click()}>Choose the file</button>
      <input
        ref={picker}
        type="file"
        accept="audio/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void addFiles([file])
        }}
      />
    </div>
  )
}

export function Desk({ onHelp }: { onHelp: () => void }) {
  const title = useStore((s) => s.song!.title)
  const looping = useStore((s) => s.song!.view.looping)
  const { audio, playing, clickOn, volume, saved, analysing } = {
    audio: useStore((s) => s.audio),
    playing: useStore((s) => s.playing),
    clickOn: useStore((s) => s.clickOn),
    volume: useStore((s) => s.volume),
    saved: useStore((s) => s.saved),
    analysing: useStore((s) => s.analysing),
  }
  const recording = useStore((s) => s.recording)
  useFollow()

  return (
    <div className="desk">
      <header className="bar">
        <button className="plain" onClick={() => void showSongs()}>
          ← Songs
        </button>
        <input
          className="title"
          value={title}
          aria-label="Song title"
          onChange={(e) => edit((song) => ({ ...song, title: e.target.value }), 'title')}
        />
        <div className="transport">
          <button className="primary play" disabled={audio !== 'ready'} onClick={togglePlay} title="Space">
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            className={`record${recording ? ' on' : ''}`}
            aria-pressed={recording !== null}
            disabled={audio !== 'ready'}
            onClick={toggleRecording}
            title="R"
          >
            {recording ? 'Stop' : 'Record'}
          </button>
          <button aria-pressed={looping} onClick={toggleLooping} title="L">
            Loop
          </button>
          <button aria-pressed={clickOn} onClick={() => setClick(!clickOn)} title="C">
            Click
          </button>
          <button onClick={() => useStore.setState({ micPanel: true })} disabled={recording !== null}>
            Microphone
          </button>
          <Position />
          <label className="volume" title="Volume of the instrumental">
            <span>Volume</span>
            <input type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
          </label>
        </div>
        <span className={`saved ${saved}`} role="status" title="Songs are stored in this browser only">
          {saved === 'failed' ? 'Not stored: save a file' : saved === 'saving' ? 'Storing…' : 'Stored'}
        </span>
        <button onClick={() => void saveFile()} title="Ctrl+S">
          Save file
        </button>
        <button onClick={() => useStore.setState({ exporting: true })} disabled={recording !== null} title="For lyrics.md and the Player Editor">
          Export
        </button>
        <button className="plain" onClick={onHelp} title="?">
          Keys
        </button>
      </header>

      {audio === 'missing' && <MissingAudio />}
      {recording && (
        <p className="recording-now" role="status">
          <b>{recording.phase === 'lead' ? 'Get ready…' : 'Recording'}</b>
          {recording.takes > 0 && <span>{recording.takes === 1 ? '1 take' : `${recording.takes} takes`} so far</span>}
          <Level side={recorder.settings.channel === 'right' ? 1 : 0} />
        </p>
      )}
      <SongMap />
      <MapTools />
      {analysing !== null && (
        <p className="listening" role="status">
          Listening for parts and beats… {Math.round(analysing * 100)}%
        </p>
      )}
      <PartView />
      <div className="paper">
        <Words />
        <Side />
      </div>
    </div>
  )
}
