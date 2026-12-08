import { when } from '../when.js';

export function DownloadTag({ at, pending }) {
  return (
    <span
      className={`tag${pending ? ' tag-pending' : ''}`}
      title={`downloaded ${when(at)}${pending ? ', not in the data folder yet' : ''}`}
    >
      ↓
    </span>
  );
}

// The themes looked at for this album, oldest first, with your notes
export function Trail({ record, fileTheme, pending, onPick, onClear }) {
  if (record.seen.length === 0) {
    return (
      <div className="trail trail-empty">
        The themes you look at in A or B will be listed here, oldest first, with your notes.
      </div>
    );
  }

  return (
    <div className="trail">
      <span className="trail-label">Looked at</span>
      <div className="trail-chips">
        {record.seen.map(({ theme, at }) => {
          const note = record.notes[theme];
          const downloaded = record.downloaded[theme];

          return (
            <button
              key={theme}
              className="chip"
              title="click: show it in A, shift-click: in B"
              onClick={(event) => onPick(event.shiftKey ? 'b' : 'a', theme)}
            >
              <span className="chip-theme">{theme}</span>
              {theme === fileTheme ? <span className="tag tag-file">file</span> : null}
              {downloaded ? <DownloadTag at={downloaded} pending={pending?.theme === theme} /> : null}
              <time>{when(at)}</time>
              {note ? <em className="chip-note">{note}</em> : null}
            </button>
          );
        })}
      </div>
      <button className="link-button" onClick={onClear} title="forget the themes looked at (notes and downloads stay)">
        clear
      </button>
    </div>
  );
}
