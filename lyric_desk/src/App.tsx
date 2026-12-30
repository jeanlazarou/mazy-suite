import { useEffect, useState } from 'react'
import {
  addFiles,
  redoEdit,
  saveFile,
  setClick,
  setEffectsOn,
  startCapture,
  stepBar,
  stepSection,
  setVoice,
  toggleLooping,
  togglePlay,
  toggleRecording,
  undoEdit,
} from './actions.ts'
import { Desk } from './components/Desk.tsx'
import { ExportPanel } from './components/ExportPanel.tsx'
import { Help } from './components/Help.tsx'
import { MicPanel } from './components/MicPanel.tsx'
import { SongList } from './components/SongList.tsx'
import { say, useStore } from './store.ts'

const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLInputElement && !['checkbox', 'range', 'button', 'file'].includes(target.type))

const KEYS: Record<string, () => void> = {
  ' ': togglePlay,
  Enter: startCapture,
  l: toggleLooping,
  c: () => setClick(!useStore.getState().clickOn),
  r: toggleRecording,
  v: () => setVoice(!useStore.getState().voiceOn),
  e: () => setEffectsOn(!useStore.getState().effectsOn),
  ArrowLeft: () => stepBar(-1),
  ArrowRight: () => stepBar(1),
  ArrowUp: () => stepSection(-1),
  ArrowDown: () => stepSection(1),
}

export function App() {
  const open = useStore((s) => s.song !== null)
  const message = useStore((s) => s.message)
  const micPanel = useStore((s) => s.micPanel)
  const exporting = useStore((s) => s.exporting)
  const [dropping, setDropping] = useState(false)
  const [help, setHelp] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const command = event.ctrlKey || event.metaKey
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      if (key === 'Escape') setHelp(false)
      // These panels have their own keys.
      const { song, micPanel, exporting } = useStore.getState()
      if (!song || micPanel || exporting) return
      if (command && key === 's') {
        event.preventDefault()
        void saveFile()
        return
      }
      if (event.ctrlKey && event.code === 'Space') {
        event.preventDefault()
        togglePlay()
        return
      }
      if (isTextField(event.target)) {
        if (key === 'Escape') (event.target as HTMLElement).blur()
        return
      }
      if (command && (key === 'z' || key === 'y')) {
        event.preventDefault()
        if (key === 'y' || event.shiftKey) redoEdit()
        else undoEdit()
        return
      }
      // A button reached with the keyboard keeps its own Space and Enter.
      if (event.target instanceof HTMLButtonElement && (key === ' ' || key === 'Enter')) return
      if (command || event.altKey) return
      // The arrows set the effects finely.
      if (key.startsWith('Arrow') && event.target instanceof HTMLInputElement && event.target.closest('.effects')) return
      if (key === '?') return setHelp((shown) => !shown)
      const action = KEYS[key]
      if (!action || (event.repeat && !key.startsWith('Arrow'))) return
      event.preventDefault()
      action()
    }
    // A button clicked with the mouse must not catch the next Space or Enter.
    const onClick = (event: MouseEvent) => {
      const button = (event.target as Element).closest?.('button')
      if (event.detail > 0 && button && document.activeElement === button) button.blur()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('click', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('click', onClick)
    }
  }, [])

  const hasFiles = (event: React.DragEvent) => event.dataTransfer.types.includes('Files')

  return (
    <div
      className="app"
      onDragOver={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        setDropping(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        setDropping(false)
        void addFiles([...event.dataTransfer.files])
      }}
    >
      {open ? <Desk onHelp={() => setHelp(true)} /> : <SongList />}
      {micPanel && <MicPanel />}
      {exporting && <ExportPanel />}
      {help && <Help onClose={() => setHelp(false)} />}
      {dropping && <div className="drop-veil">Drop it here</div>}
      {message && (
        <div className="message" role="alert">
          <span>{message}</span>
          <button className="plain" onClick={() => say(null)}>
            Close
          </button>
        </div>
      )}
    </div>
  )
}
