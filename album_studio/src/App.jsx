import { useEffect, useState } from 'react';

import { auditAlbum } from './audit.js';
import { dataRoot, inPool, loadJson } from './data.js';
import { answers, defaultPlayerUrl } from './preview.js';
import { albumRecord, loadState, saveState, updateAlbum } from './store.js';
import { AlbumList } from './components/AlbumList.jsx';
import { AlbumView } from './components/AlbumView.jsx';
import { ChecksView } from './components/ChecksView.jsx';
import { Header } from './components/Header.jsx';

function NoData({ error }) {
  return (
    <div className="no-data">
      <h2>No albums found</h2>
      <p>
        The studio reads <code>data/albums.json</code> ({error}). Link the data folder first, from the suite’s root:
      </p>
      <pre>scripts/link_data.sh library album_studio</pre>
      <p>
        or <code>demo</code> instead of <code>library</code> for the demo album.
      </p>
    </div>
  );
}

export function App() {
  const [state, setState] = useState(loadState);
  const [root, setRoot] = useState(null);
  const [entries, setEntries] = useState(null);
  const [audits, setAudits] = useState({});
  const [failure, setFailure] = useState(null);
  const [player, setPlayer] = useState({ status: 'waiting', version: null });
  const [frameKey, setFrameKey] = useState(0);

  useEffect(() => saveState(state), [state]);

  useEffect(() => {
    let current = true;

    (async () => {
      const found = await dataRoot();
      const list = await loadJson('albums.json');

      if (!current) return;

      setRoot(found);

      if (list.error || !Array.isArray(list.value)) {
        setFailure(list.error ?? 'not a list of albums');
        return;
      }

      const albums = list.value.filter((entry) => entry && typeof entry.name === 'string');

      setEntries(albums);

      await inPool(albums, 4, async (entry) => {
        if (!current) return;

        const audit = await auditAlbum(entry);

        if (current) setAudits((all) => ({ ...all, [entry.name]: audit }));
      });
    })();

    return () => {
      current = false;
    };
  }, []);

  const playerUrl = state.playerUrl ?? (root ? defaultPlayerUrl(root) : null);

  // null while looking; no frame is made before something answers, and the
  // address is tried again every few seconds until it does
  const [reachable, setReachable] = useState(null);

  useEffect(() => {
    if (!playerUrl) return undefined;

    let current = true;
    let timer = null;

    const probe = async () => {
      const up = await answers(playerUrl);

      if (!current) return;

      setReachable(up);

      if (!up) timer = setTimeout(probe, 2000);
    };

    setReachable(null);
    probe();

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [playerUrl]);

  const selected = entries?.some((entry) => entry.name === state.album) ? state.album : entries?.[0]?.name;

  const audit = selected ? audits[selected] : null;

  const openAlbum = (name) => setState((s) => ({ ...s, album: name, page: 'album' }));

  const reloadAlbum = async () => {
    const entry = entries.find((e) => e.name === selected);
    const fresh = await auditAlbum(entry);

    setAudits((all) => ({ ...all, [selected]: fresh }));
    setFrameKey((key) => key + 1);
  };

  const main = () => {
    if (failure) return <NoData error={failure} />;
    if (!entries) return <p className="muted pad">Reading albums.json…</p>;

    if (state.page === 'checks') return <ChecksView entries={entries} audits={audits} onOpen={openAlbum} />;

    if (!audit) return <p className="muted pad">Reading the album’s files…</p>;

    return (
      <AlbumView
        audit={audit}
        record={albumRecord(state, selected)}
        onRecord={(update) => setState((s) => updateAlbum(s, selected, update))}
        playerUrl={playerUrl}
        reachable={reachable}
        layout={state.layout}
        onLayout={(layout) => setState((s) => ({ ...s, layout }))}
        frameKey={frameKey}
        onReload={reloadAlbum}
        onPlayer={setPlayer}
      />
    );
  };

  return (
    <div className="studio">
      <Header
        page={state.page}
        onPage={(page) => setState((s) => ({ ...s, page }))}
        playerUrl={playerUrl}
        onPlayerUrl={(url) => {
          setPlayer({ status: 'waiting', version: null });
          setState((s) => ({ ...s, playerUrl: url }));
        }}
        player={player}
        reachable={reachable}
      />
      <div className="studio-body">
        {entries ? (
          <AlbumList
            entries={entries}
            audits={audits}
            recordOf={(name) => albumRecord(state, name)}
            selected={selected}
            onSelect={openAlbum}
          />
        ) : (
          <nav />
        )}
        <main className="studio-main">{main()}</main>
      </div>
    </div>
  );
}
