import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { showSongs } from './actions.ts'
import { startAutosave } from './storage/autosave.ts'
import { waiting } from './storage/db.ts'
import { say } from './store.ts'
import './styles.css'

waiting.onBlocked = () => say('Close the other Lyric Desk tabs: this newer version has to update the storage they are using.')
startAutosave()
void showSongs()
createRoot(document.getElementById('root')!).render(<App />)
