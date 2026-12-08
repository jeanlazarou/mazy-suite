import { DESCRIPTION_THEMES } from '../player.js';
import { PreviewFrame, useBoxSize } from './PreviewFrame.jsx';

const SWITCHES = [
  { flag: 'timeline', label: 'timeline' },
  { flag: 'dark', label: 'dark' },
  { flag: 'mobile', label: 'phone' },
];

function ThemeSelect({ value, onChange }) {
  return (
    <select value={value ?? ''} onChange={(event) => onChange(event.target.value)}>
      {value ? null : <option value="">pick a theme…</option>}
      {DESCRIPTION_THEMES.map((theme) => (
        <option key={theme} value={theme}>
          {theme}
        </option>
      ))}
    </select>
  );
}

// One side of the comparison: a theme, its switches, a note about it for this
// album, the download, and the preview filling the rest.
export function Slot({ slot, view, hidden, onView, onTheme, note, onNote, saved, download, frame }) {
  const [box, size] = useBoxSize();
  const label = slot.toUpperCase();

  return (
    <section className={`slot slot-${slot}${hidden ? ' hidden' : ''}`} aria-hidden={hidden}>
      <header className="slot-head">
        <span className={`slot-mark slot-${slot}`}>{label}</span>
        <ThemeSelect value={view?.theme} onChange={onTheme} />
        {saved ? (
          <span className={`tag tag-${saved.kind}`} title={saved.title}>
            {saved.text}
          </span>
        ) : null}
        {view
          ? SWITCHES.map(({ flag, label }) => (
              <label key={flag} className="switch">
                <input type="checkbox" checked={Boolean(view[flag])} onChange={() => onView({ ...view, [flag]: !view[flag] })} />
                {label}
              </label>
            ))
          : null}
        {view ? (
          <input
            className="note"
            value={note ?? ''}
            placeholder={`a note on ${view.theme} for this album…`}
            onChange={(event) => onNote(event.target.value)}
          />
        ) : null}
        {view ? (
          <button className="download" disabled={!download.enabled} title={download.title} onClick={download.run}>
            ↓ .md
          </button>
        ) : null}
      </header>
      <div className="slot-box" ref={box}>
        {view ? (
          <PreviewFrame
            key={frame.key}
            playerUrl={frame.playerUrl}
            list={frame.list}
            view={view}
            width={size.width}
            height={size.height}
            onReady={frame.onReady}
            onSilent={frame.onSilent}
            title={`${label}: ${view.theme}`}
          />
        ) : (
          <p className="slot-empty">
            Pick a theme for {label}: shift-click a thumbnail, click its <b>B</b>, or choose one above.
          </p>
        )}
      </div>
    </section>
  );
}
