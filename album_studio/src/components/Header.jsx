import { useEffect, useState } from 'react';

import packageInfo from '../../package.json';

function PlayerStatus({ player, playerUrl, reachable }) {
  if (reachable === false) {
    return <span className="player-status silent">the player is not running at this address</span>;
  }

  if (reachable === null) return <span className="player-status">looking for the player…</span>;

  if (player.status === 'ready') {
    return (
      <span className="player-status ready" title={`the previews are drawn by the player at ${playerUrl}`}>
        player {player.version}
      </span>
    );
  }

  if (player.status === 'silent') {
    return (
      <span className="player-status silent">
        something answers at this address, but not a player with the preview mode (version 6.12.0 or later):
        another app on the same port?
      </span>
    );
  }

  return <span className="player-status">waiting for the player…</span>;
}

export function Header({ page, onPage, playerUrl, onPlayerUrl, player, reachable }) {
  const [draft, setDraft] = useState(playerUrl);

  useEffect(() => setDraft(playerUrl), [playerUrl]);

  const commit = () => {
    const value = draft.trim();

    if (value && value !== playerUrl) onPlayerUrl(value);
    else setDraft(playerUrl);
  };

  return (
    <header className="studio-head">
      <h1>
        Album Studio <span className="version">v{packageInfo.version}</span>
      </h1>
      <nav className="pages">
        <button className={page === 'album' ? 'active' : ''} onClick={() => onPage('album')}>
          Album
        </button>
        <button className={page === 'checks' ? 'active' : ''} onClick={() => onPage('checks')}>
          Checks
        </button>
      </nav>
      <span className="spacer" />
      <label className="player-url" title="the player that draws the previews">
        player
        <input
          value={draft ?? ''}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              setDraft(playerUrl);
              event.currentTarget.blur();
            }
          }}
        />
      </label>
      <PlayerStatus player={player} playerUrl={playerUrl} reachable={reachable} />
    </header>
  );
}
