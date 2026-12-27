import { useState } from 'react';
import { useMixStore } from '../state/store';
import { selectActiveVersion, selectOriginal, versionLabel } from '../state/versions';
import { parseLink } from '../model/variation';
import { switchVersion } from '../actions/switch_version';
import { addVariation } from '../actions/add_variation';
import { showToast } from '../actions/show_toast';

// Under the transport, for a shared song: its versions, one click apart, and
// what the one shown is.
export default function VersionBar() {
  const shared = useMixStore((s) => s.shared);
  const versions = useMixStore((s) => s.versions);
  const active = useMixStore(selectActiveVersion);
  const tracks = useMixStore((s) => s.tracks);
  const original = useMixStore(selectOriginal);
  const [pasting, setPasting] = useState(false);
  if (!shared || !active) return null;

  const labels = versions.map(versionLabel);
  const label = (v, i) => {
    const nth = labels.slice(0, i + 1).filter((l) => l === labels[i]).length;
    return nth > 1 ? `${labels[i]} ${nth}` : labels[i];
  };
  const removed = original.mix.tracks.filter((t) => !tracks.some((x) => x.id === t.id)).map((t) => t.name);

  const paste = async (e) => {
    e.preventDefault();
    const link = parseLink(new FormData(e.target).get('link'));
    if (!link?.v) showToast('That is not a link to a variation');
    else if (new URL(link.song, window.location.href).href !== new URL(shared.dir, window.location.href).href) {
      showToast('That variation is of another song');
    } else if (await addVariation(link.v)) setPasting(false);
  };

  return (
    <div className="versions">
      <strong className="song-title">{shared.title}</strong>
      <span className="tabs">
        {versions.map((v, i) => (
          <button
            key={v.id}
            className={v === active ? 'on' : ''}
            aria-pressed={v === active}
            title={v.note || (v.kind === 'original' ? 'The mix as published' : undefined)}
            onClick={() => switchVersion(v.id)}
          >{label(v, i)}</button>
        ))}
        <button
          title="Paste another variation's link, to compare it with these"
          aria-expanded={pasting}
          onClick={() => setPasting(!pasting)}
        >+ Variation</button>
      </span>
      {pasting ? (
        <form className="paste" onSubmit={paste}>
          <input name="link" placeholder="Paste the link of a variation" aria-label="Link of a variation" autoFocus />
          <button type="submit">Add</button>
        </form>
      ) : (
        <span className="note">
          {active.kind === 'original' && versions.length === 1 && 'Change anything to start a variation of your own'}
          {active.note && `“${active.note}”`}
          {active.from && active.from !== 'Original' && <span className="dim"> from {active.from}’s</span>}
          {removed.length > 0 && <span className="dim"> without {removed.join(', ')}</span>}
        </span>
      )}
    </div>
  );
}
