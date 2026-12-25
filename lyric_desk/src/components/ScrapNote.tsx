import { goTo } from '../actions.ts'
import { changeScrap, removeScrap } from '../model/song.ts'
import type { Scrap } from '../model/types.ts'
import { edit, endEdit, useStore } from '../store.ts'
import { moment } from './format.ts'

/** Marks a dragged scrap, so nothing else dropped on the lines is taken for one. */
export const SCRAP_TYPE = 'application/x-lyric-scrap'

export function ScrapNote({ scrap, onUse }: { scrap: Scrap; onUse: () => void }) {
  const grid = useStore((s) => s.song!.grid)
  return (
    <li className="scrap">
      <span
        className="grip"
        draggable
        title="Drag it into the lines"
        onDragStart={(event) => {
          event.dataTransfer.setData(SCRAP_TYPE, scrap.id)
          event.dataTransfer.effectAllowed = 'move'
        }}
      >
        ⠿
      </span>
      {scrap.at !== null && (
        <button className="when" onClick={() => goTo(scrap.at!)} title="Go to where it was caught">
          {moment(grid, scrap.at)}
        </button>
      )}
      <input
        value={scrap.text}
        size={Math.max(4, scrap.text.length)}
        aria-label="Scrap"
        onChange={(e) => edit((song) => changeScrap(song, scrap.id, { text: e.target.value }), `scrap ${scrap.id}`)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={() => {
          endEdit()
          if (!scrap.text.trim()) edit((song) => removeScrap(song, scrap.id))
        }}
      />
      <button className="plain" onClick={onUse} title="Make it a line of the part shown">
        To a line
      </button>
      <button className="plain" onClick={() => edit((song) => removeScrap(song, scrap.id))} aria-label={`Delete ${scrap.text}`}>
        ×
      </button>
    </li>
  )
}
