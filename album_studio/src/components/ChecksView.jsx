import { useState } from 'react';

import { DESCRIPTION_THEMES } from '../player.js';
import { IssueCounts, IssueList } from './Issues.jsx';

const LEVELS = [
  { level: 'error', label: 'errors' },
  { level: 'warning', label: 'warnings' },
  { level: 'info', label: 'notes' },
];

function ThemeUsage({ audits }) {
  const usage = {};

  audits.forEach(({ md, file }) => {
    if (md === null) return;

    usage[file.theme] = (usage[file.theme] ?? 0) + 1;
  });

  const unused = DESCRIPTION_THEMES.filter((theme) => !usage[theme]);

  return (
    <div className="usage">
      <h3>Themes in use</h3>
      <div className="usage-chips">
        {Object.entries(usage)
          .sort(([, a], [, b]) => b - a)
          .map(([theme, count]) => (
            <span key={theme} className="usage-chip">
              {theme} <b>{count}</b>
            </span>
          ))}
      </div>
      {unused.length > 0 ? <p className="muted">Not used yet: {unused.join(', ')}</p> : null}
    </div>
  );
}

// The problems of every album, and which themes they use
export function ChecksView({ entries, audits, onOpen }) {
  const [levels, setLevels] = useState({ error: true, warning: true, info: false });

  const done = entries.map(({ name }) => audits[name]).filter(Boolean);
  const pending = entries.length - done.length;

  const shown = done
    .map((audit) => ({ audit, issues: audit.issues.filter((issue) => levels[issue.level]) }))
    .filter(({ issues }) => issues.length > 0);

  return (
    <div className="checks-view">
      <div className="checks-head">
        <h2>Checks</h2>
        {LEVELS.map(({ level, label }) => (
          <label key={level} className="switch">
            <input type="checkbox" checked={levels[level]} onChange={() => setLevels({ ...levels, [level]: !levels[level] })} />
            {label}
          </label>
        ))}
        <span className="muted">
          {pending > 0
            ? `reading ${pending} more album${pending === 1 ? '' : 's'}…`
            : `${done.length - shown.length} of ${done.length} albums have nothing to show`}
        </span>
      </div>

      <ThemeUsage audits={done} />

      {shown.map(({ audit, issues }) => (
        <section key={audit.name} className="checks-album">
          <button className="checks-album-title" onClick={() => onOpen(audit.name)}>
            <img src={audit.cover} alt="" loading="lazy" />
            {audit.title}
            <span className="muted">{audit.name}</span>
            <IssueCounts issues={issues} />
          </button>
          <IssueList issues={issues} />
        </section>
      ))}
    </div>
  );
}
