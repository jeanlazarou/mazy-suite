import { useEffect, useRef } from 'react';

import { withTheme } from '../description.js';
import { DESCRIPTION_THEMES } from '../player.js';
import {
  DEFAULT_VIEW,
  clearTrail,
  forgetDownloads,
  markDownloaded,
  pendingDownload,
  setNote,
  setSlot,
} from '../store.js';
import { when } from '../when.js';
import { AlbumIssues } from './Issues.jsx';
import { Overview } from './Overview.jsx';
import { Slot } from './Slot.jsx';
import { Trail } from './Trail.jsx';

const LAYOUTS = [
  { layout: 'split', label: 'A | B' },
  { layout: 'a', label: 'A' },
  { layout: 'b', label: 'B' },
];

function saveFile(name, text) {
  const link = document.createElement('a');

  link.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  link.download = name;
  link.click();

  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const typing = (target) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName);

function PlayerMissing({ playerUrl, reachable }) {
  if (reachable === null) {
    return (
      <div className="player-missing">
        <p className="muted">
          Looking for the player at <code>{playerUrl}</code>…
        </p>
      </div>
    );
  }

  return (
    <div className="player-missing">
      <h3>The player is not running</h3>
      <p>
        Nothing answers at <code>{playerUrl}</code>. The previews are drawn by the player itself, so it has to
        run next to the studio. In another terminal, from the suite’s root:
      </p>
      <pre>cd player &amp;&amp; pnpm dev</pre>
      <p className="muted">
        The previews appear as soon as it answers, no need to reload. If the player runs at another address
        (another port, or a deployed player), change it at the top right.
      </p>
    </div>
  );
}

export function AlbumView({ audit, record, onRecord, playerUrl, reachable, layout, onLayout, frameKey, onReload, onPlayer }) {
  const playerUp = reachable === true;
  const { file } = audit;
  const a = record.a ?? { theme: file.theme, ...DEFAULT_VIEW };
  const b = record.b;
  const pending = pendingDownload(record, audit.md === null ? null : file);

  const setView = (slot, view) => onRecord((r) => setSlot(r, slot, view, Date.now()));

  const pick = (slot, theme) => {
    if (slot === 'a') setView('a', { ...a, theme });
    else setView('b', { ...(b ?? a), theme });

    // the slot being looked at alone is the one that changed
    if (layout !== 'split' && layout !== slot) onLayout(slot);
  };

  // how the theme in a slot stands against the description file
  const saved = (theme) => {
    if (audit.md === null) return null;

    if (file.known && file.theme === theme) {
      return { kind: 'file', text: 'in the file', title: `${audit.name}.md uses ${theme}` };
    }

    if (pending?.theme === theme) {
      return {
        kind: 'pending',
        text: '↓ not in the data folder yet',
        title: `downloaded ${when(pending.at)}: put it in the data folder in place of the old one, then press reload`,
      };
    }

    return {
      kind: 'unsaved',
      text: `not saved · file: ${file.known ? file.theme : file.raw}`,
      title: `only shown here: ↓ .md gives ${audit.name}.md with ${theme}`,
    };
  };

  const download = (theme) => {
    const unchanged = file.known && file.theme === theme;

    return {
      enabled: audit.md !== null && !unchanged,
      title:
        audit.md === null
          ? audit.htmlDescription
            ? 'this album has an HTML description, which has no theme'
            : `there is no ${audit.name}.md to change`
          : unchanged
            ? `${audit.name}.md already uses ${theme}`
            : `download ${audit.name}.md with $THEME:${theme}, to put in the data folder in place of the old one`,
      run: () => {
        saveFile(`${audit.name}.md`, withTheme(audit.md, theme));
        onRecord((r) => markDownloaded(r, theme, Date.now()));
      },
    };
  };

  // ← → step A through the themes (with shift, B); x flips between A and B
  const keys = useRef(null);

  keys.current = (event) => {
    if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const slot = event.shiftKey ? 'b' : 'a';
      const current = (slot === 'a' ? a : b ?? a).theme;
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const index = (DESCRIPTION_THEMES.indexOf(current) + step + DESCRIPTION_THEMES.length) % DESCRIPTION_THEMES.length;

      event.preventDefault();
      pick(slot, DESCRIPTION_THEMES[index]);
    } else if (event.key === 'x' && b) {
      onLayout(layout === 'a' ? 'b' : 'a');
    }
  };

  useEffect(() => {
    const listener = (event) => keys.current(event);

    window.addEventListener('keydown', listener);

    return () => window.removeEventListener('keydown', listener);
  }, []);

  const frame = (slot) => ({
    key: `${frameKey}|${playerUrl}|${audit.name}`,
    playerUrl,
    list: audit.name,
    onReady: slot === 'a' ? ({ version }) => onPlayer({ status: 'ready', version }) : undefined,
    onSilent: slot === 'a' ? () => onPlayer({ status: 'silent' }) : undefined,
  });

  const slotProps = (slot, view) => ({
    slot,
    view,
    hidden: layout !== 'split' && layout !== slot,
    onView: (next) => setView(slot, next),
    onTheme: (theme) => pick(slot, theme),
    note: view ? record.notes[view.theme] : null,
    onNote: (note) => onRecord((r) => setNote(r, view.theme, note)),
    saved: view ? saved(view.theme) : null,
    download: view ? download(view.theme) : null,
    frame: frame(slot),
  });

  return (
    <div className="album-view">
      <div className="album-head">
        <img className="album-cover" src={audit.cover} alt="" />
        <h2>{audit.title}</h2>
        <span className="album-file">
          {audit.htmlDescription ? (
            'HTML description'
          ) : audit.md === null ? (
            'no description file'
          ) : (
            <>
              in the file: <b>{file.raw === null ? 'no theme (default)' : file.theme}</b>
              {file.known ? null : <span className="count-error"> ($THEME:{file.raw} is unknown)</span>}
            </>
          )}
        </span>
        {pending ? (
          <span
            className="album-pending"
            title={`put the downloaded ${audit.name}.md in the data folder in place of the old one, then press reload`}
          >
            downloaded: <b>{pending.theme}</b> {when(pending.at)}, not in the data folder yet
            <button
              className="link-button"
              onClick={() => onRecord((r) => forgetDownloads(r, Date.now()))}
              title="you are not using this download: the file keeps its theme"
            >
              forget
            </button>
          </span>
        ) : null}
        <button className="link-button" onClick={onReload} title="read the album’s files again and reload the previews">
          reload
        </button>
        <span className="spacer" />
        <span className="layouts">
          {LAYOUTS.map(({ layout: option, label }) => (
            <button
              key={option}
              className={option === layout ? 'active' : ''}
              disabled={option !== 'split' && option !== 'a' && !b}
              onClick={() => onLayout(option)}
            >
              {label}
            </button>
          ))}
        </span>
        <span className="keys" title="keyboard">
          ← → A’s theme · ⇧ ← → B’s ·{' '}
          <span className={b ? '' : 'key-off'} title={b ? undefined : 'nothing to flip to: pick a theme for B first'}>
            x flips A/B
          </span>
        </span>
      </div>

      <AlbumIssues key={`${audit.name}|${frameKey}`} issues={audit.issues} />

      {playerUp ? (
        <Overview
          key={`${frameKey}|${playerUrl}|${audit.name}`}
          list={audit.name}
          playerUrl={playerUrl}
          view={{ timeline: a.timeline, dark: a.dark }}
          a={a}
          b={b}
          fileTheme={audit.md === null ? null : file.theme}
          pending={pending}
          record={record}
          onPick={pick}
        />
      ) : null}

      <Trail
        record={record}
        fileTheme={audit.md === null ? null : file.theme}
        pending={pending}
        onPick={pick}
        onClear={() => onRecord(clearTrail)}
      />

      {playerUp ? (
        <div className={`compare compare-${layout}`}>
          <Slot {...slotProps('a', a)} />
          <Slot {...slotProps('b', b)} />
        </div>
      ) : (
        <PlayerMissing playerUrl={playerUrl} reachable={reachable} />
      )}
    </div>
  );
}
