// What the studio remembers between visits, in localStorage: the player it
// talks to, where you were, and for each album what you looked at, the notes
// you wrote and the themes you downloaded.

const KEY = 'album-studio';

// how a first-time visitor sees the description: the player starts dark
export const DEFAULT_VIEW = { timeline: false, dark: true, mobile: false };

const DEFAULTS = { playerUrl: null, album: null, page: 'album', layout: 'split', albums: {} };

export const EMPTY_RECORD = { a: null, b: null, seen: [], notes: {}, downloaded: {}, forgotten: 0 };

export function loadState(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY));

    return saved && typeof saved === 'object' ? { ...DEFAULTS, ...saved } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveState(state, storage = globalThis.localStorage) {
  storage.setItem(KEY, JSON.stringify(state));
}

export function albumRecord(state, name) {
  return { ...EMPTY_RECORD, ...state.albums[name] };
}

export function updateAlbum(state, name, update) {
  return { ...state, albums: { ...state.albums, [name]: update(albumRecord(state, name)) } };
}

// one entry per theme, oldest first: a theme seen again moves to the end
export function markSeen(record, theme, at) {
  return {
    ...record,
    seen: [...record.seen.filter((entry) => entry.theme !== theme), { theme, at }],
  };
}

export function setSlot(record, slot, view, at) {
  const next = { ...record, [slot]: view };

  return view && record[slot]?.theme !== view.theme ? markSeen(next, view.theme, at) : next;
}

export function setNote(record, theme, note) {
  const notes = { ...record.notes };

  if (note.trim()) notes[theme] = note;
  else delete notes[theme];

  return { ...record, notes };
}

export function markDownloaded(record, theme, at) {
  return { ...record, downloaded: { ...record.downloaded, [theme]: at } };
}

// The last download while the description file does not have its theme: the
// new file is not in the data folder yet, or has not been read again since.
// `file` is what fileTheme found, null when there is no file. Downloads made
// before a "forget" do not count.
export function pendingDownload(record, file) {
  if (!file) return null;

  const [theme, at] = Object.entries(record.downloaded).reduce(
    (last, entry) => (entry[1] > last[1] ? entry : last),
    [null, record.forgotten]
  );

  return theme !== null && (theme !== file.theme || !file.known) ? { theme, at } : null;
}

export function forgetDownloads(record, at) {
  return { ...record, forgotten: at };
}

export function clearTrail(record) {
  return { ...record, seen: [] };
}
