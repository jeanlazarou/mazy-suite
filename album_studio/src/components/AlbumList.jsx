import { useState } from 'react';

import { IssueCounts } from './Issues.jsx';

export function AlbumList({ entries, audits, selected, onSelect }) {
  const [filter, setFilter] = useState('');
  const wanted = filter.trim().toLowerCase();

  const shown = entries.filter(({ name }) => {
    if (!wanted) return true;

    const audit = audits[name];

    return [name, audit?.title, audit?.file.theme].some((text) => text?.toLowerCase().includes(wanted));
  });

  return (
    <nav className="album-list">
      <input
        className="album-filter"
        type="search"
        value={filter}
        placeholder={`filter ${entries.length} albums, by name or theme`}
        onChange={(event) => setFilter(event.target.value)}
      />
      <ul>
        {shown.map(({ name, color }) => {
          const audit = audits[name];

          return (
            <li key={name}>
              <button className={`album-row${name === selected ? ' selected' : ''}`} onClick={() => onSelect(name)}>
                <span className="album-thumb" style={{ background: color || 'transparent' }}>
                  {audit ? <img src={audit.cover} alt="" loading="lazy" /> : null}
                </span>
                <span className="album-row-text">
                  <span className="album-row-title">{audit?.title ?? name}</span>
                  <span className="album-row-theme">
                    {audit ? (audit.md === null ? '—' : audit.file.theme) : 'reading…'}
                  </span>
                </span>
                {audit ? <IssueCounts issues={audit.issues} levels={['error', 'warning']} /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
