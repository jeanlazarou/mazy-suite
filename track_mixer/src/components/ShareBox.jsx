import { useEffect, useRef, useState } from 'react';
import { useMixStore } from '../state/store';
import { keepableVariations, parentLabel, selectActiveVersion, versionLabel, versionLabels } from '../state/versions';
import { serializeMix } from '../model/mixdoc';
import { makeLink } from '../model/variation';
import { makeVersionLink } from '../actions/make_version_link';
import { saveVariationList } from '../actions/save_variation_list';
import { toggleShare } from '../actions/toggle_share';
import { downloadBlob } from '../utils';

const NAME_KEY = 'track-mixer:name';
const PAGE_KEY = 'track-mixer:page';

const remembered = (key) => {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
};
const remember = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // typed again next time
  }
};

function LinkField({ link }) {
  const ref = useRef(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [link]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch { // no clipboard on a plain http page: select it, to copy by hand
      ref.current.focus();
      ref.current.select();
    }
  };

  return (
    <div className="link-field">
      <input ref={ref} readOnly value={link} aria-label="Link" onFocus={(e) => e.target.select()} />
      <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

// The user's own version of a shared song: sign it, get its link
function Propose() {
  const active = useMixStore(selectActiveVersion);
  const [by, setBy] = useState(active.by || remembered(NAME_KEY));
  const [note, setNote] = useState(active.note);
  const [link, setLink] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    remember(NAME_KEY, by.trim());
    setLink(await makeVersionLink({ by: by.trim(), note: note.trim() }));
  };
  const typed = (set) => (e) => {
    set(e.target.value);
    setLink(null); // the link carries the name and note: it needs making again
  };

  return (
    <>
      <h2>Propose your variation</h2>
      <form onSubmit={submit}>
        <label>Your name<input value={by} onChange={typed(setBy)} maxLength={60} required autoFocus={!by} /></label>
        <label>
          What you changed, and why
          <textarea value={note} onChange={typed(setNote)} maxLength={300} rows={2} autoFocus={!!by} />
        </label>
        <button type="submit" className="on">Make the link</button>
      </form>
      {link && (
        <>
          <LinkField link={link} />
          <p className="dim">
            Paste it where the others will see it. Your variation is in the link itself: it is kept
            nowhere else, and changing the mix again needs a new link.
          </p>
        </>
      )}
    </>
  );
}

function ShareReceived() {
  const active = useMixStore(selectActiveVersion);
  const [link, setLink] = useState('');
  useEffect(() => {
    makeVersionLink().then(setLink);
  }, [active.id]);
  return (
    <>
      <h2>{active.kind === 'original' ? 'Link to this song' : `Link to ${versionLabel(active)}’s variation`}</h2>
      <LinkField link={link} />
      <p className="dim">To propose a variation of your own, change the mix first.</p>
    </>
  );
}

// For whoever looks after the song's folder: which variations everyone finds
// in the song, without needing their links
function Keep() {
  const s = useMixStore();
  const [picked, setPicked] = useState({}); // key -> boolean, where it was clicked
  const [saved, setSaved] = useState(false);
  const all = keepableVariations(s);
  if (s.listError) {
    return (
      <p className="problem keep">
        The song’s variations.json could not be read ({s.listError}). Reload the page before
        changing the list: saving it now would lose what is in it.
      </p>
    );
  }
  if (!all.length) return null;

  const labels = versionLabels(s.versions);
  const nameOf = (v) => labels.get(s.versions.find((x) => x.variation?.key === v.key)?.id) ?? (v.by || 'Variation');
  const before = new Set(s.published.map((v) => v.key));
  const shown = selectActiveVersion(s).variation?.key;
  const isKept = (v) => picked[v.key] ?? (before.has(v.key) || (!saved && v.key === shown));
  const kept = all.filter(isKept);
  const changed = kept.length !== before.size || kept.some((v) => !before.has(v.key));

  const save = () => {
    saveVariationList(kept);
    setPicked({});
    setSaved(true);
  };

  return (
    <div className="keep">
      <h2>Keep variations with the song</h2>
      <p className="dim">
        For whoever looks after the song’s folder: everyone who opens the song finds the ones
        ticked here, without their links.
      </p>
      {all.map((v) => {
        const parent = parentLabel(s.versions, v);
        return (
          <label key={v.key}>
            <input
              type="checkbox"
              checked={isKept(v)}
              onChange={(e) => {
                setPicked({ ...picked, [v.key]: e.target.checked });
                setSaved(false);
              }}
            />
            <span>
              {nameOf(v)}
              {v.note && <span className="dim"> “{v.note}”</span>}
              {parent && <span className="dim"> from {parent}’s</span>}
            </span>
          </label>
        );
      })}
      <button type="button" disabled={!changed} onClick={save}>Save variations.json</button>
      {saved && !changed && <p>Now upload it next to the song’s mix.json, in place of the one there.</p>}
    </div>
  );
}

// A song opened from local files or the suite: how to put it online
function Publish() {
  const song = useMixStore((s) => s.song);
  const tracks = useMixStore((s) => s.tracks);
  const [title, setTitle] = useState(song?.title ?? '');
  const [folder, setFolder] = useState('');
  const isLocal = /^(localhost|127\.|\[::1\])/.test(window.location.host);
  const [page, setPage] = useState(remembered(PAGE_KEY) || (isLocal ? '' : window.location.href.split('#')[0]));

  const saveDoc = (e) => {
    e.preventDefault();
    const s = useMixStore.getState();
    const named = { album: s.song?.album ?? null, title: title.trim() };
    useMixStore.setState({ song: named });
    const doc = serializeMix({ ...s, song: named });
    downloadBlob(new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }), 'mix.json');
  };

  const fileless = tracks.filter((t) => !t.fileName).map((t) => t.name);
  // decoded, to read well in the link, except what would change its meaning
  const readable = (path) => path.split('%25').map(decodeURI).join('%25');

  let link = null;
  let problem = null;
  if (page.trim() && folder.trim()) {
    try {
      const mixer = new URL(page.trim());
      const at = new URL(folder.trim().replace(/\/+$/, ''), mixer);
      if (at.origin !== mixer.origin) problem = 'The song has to be on the same site as Track Mixer.';
      else link = makeLink(mixer.href, readable(at.pathname));
    } catch {
      problem = 'Both have to be web addresses, starting with https://';
    }
  }

  return (
    <>
      <h2>Put this song online</h2>
      {fileless.length > 0 && (
        <p className="problem">Open the song’s stems first: no audio file for {fileless.join(', ')}.</p>
      )}
      <form onSubmit={saveDoc}>
        <label>
          1. Name the song, and save its mix next to the stems
          <span className="link-field">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" required />
            <button type="submit">Save mix.json</button>
          </span>
        </label>
      </form>
      <p>2. Upload the folder, stems and mix.json, to your site.</p>
      <label>
        3. Its address there
        <input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="https://…/my-song" />
      </label>
      <label>
        and the address of Track Mixer on the same site
        <input
          value={page}
          onChange={(e) => {
            setPage(e.target.value);
            remember(PAGE_KEY, e.target.value.trim());
          }}
          placeholder="https://…/track_mixer/"
        />
      </label>
      {problem && <p className="problem">{problem}</p>}
      {link && (
        <>
          <p>4. The link for the others:</p>
          <LinkField link={link} />
          <p className="dim">Anyone who has it can listen, and download the stems.</p>
        </>
      )}
    </>
  );
}

export default function ShareBox() {
  const open = useMixStore((s) => s.shareOpen);
  const active = useMixStore(selectActiveVersion);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && toggleShare();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={toggleShare}>
      <div className="modal share" role="dialog" aria-label="Share" onClick={(e) => e.stopPropagation()}>
        {!active ? <Publish /> : active.kind === 'mine' ? <Propose /> : <ShareReceived />}
        {active && <Keep />}
      </div>
    </div>
  );
}
