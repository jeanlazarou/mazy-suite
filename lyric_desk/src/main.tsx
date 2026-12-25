import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { showSongs } from './actions.ts'
import { startAutosave } from './storage/autosave.ts'
import './styles.css'

startAutosave()
void showSongs()
createRoot(document.getElementById('root')!).render(<App />)
