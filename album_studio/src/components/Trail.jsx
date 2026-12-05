const sameDay = (a, b) => a.toDateString() === b.toDateString();

export function when(at, now = new Date()) {
  const date = new Date(at);

  if (sameDay(date, now)) {
    return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

// The themes looked at for this album, oldest first, with your notes
export function Trail({ record, fileTheme, onPick, onClear }) {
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
              title={`click: show it in A, shift-click: in B${downloaded ? `\ndownloaded ${when(downloaded)}` : ''}`}
              onClick={(event) => onPick(event.shiftKey ? 'b' : 'a', theme)}
            >
              <span className="chip-theme">{theme}</span>
              {theme === fileTheme ? <span className="tag tag-file">file</span> : null}
              {downloaded ? <span className="tag">↓</span> : null}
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
