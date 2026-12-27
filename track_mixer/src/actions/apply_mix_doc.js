import { useMixStore } from '../state/store';
import { slugify } from '../model/mixdoc';
import { GROUP_COLORS } from './create_group';
import { uid } from './ids';

// Shared by open_files and open_suite_song: apply a parsed mix document
// onto the currently loaded tracks (matched by file name, then name slug).

const toPoints = (envelope) => envelope.map(([t, v]) => ({ id: uid('pt'), t, v }));
const toRegions = (regions) => regions.map((r) => ({ id: uid('rgn'), ...r }));
const titleCase = (slug) => slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const matchTrack = (tracks, stem) =>
  tracks.find((t) => t.fileName && t.fileName === stem.file) ??
  tracks.find((t) => slugify(t.name) === stem.id);

// The mix a document describes, on the given tracks: { tracks, groups, master }
export function mixFromDoc(doc, tracks, master) {
  const groupIdBySlug = new Map();
  const groups = doc.groups.map((g, i) => {
    const id = uid('grp');
    groupIdBySlug.set(g.id, id);
    return {
      id,
      name: titleCase(g.id),
      color: GROUP_COLORS[i % GROUP_COLORS.length],
      isGroup: true,
      env: toPoints(g.envelope),
      regions: [],
    };
  });
  let mixed = tracks;
  for (const stem of doc.stems) {
    const track = matchTrack(mixed, stem);
    const entry = doc.tracks[stem.id];
    if (!track || !entry) continue;
    mixed = mixed.map((t) => (t !== track ? t : {
      ...t,
      env: toPoints(entry.envelope),
      regions: toRegions(entry.regions),
      pan: toPoints(entry.pan ?? []),
      mute: entry.mute,
      eq: entry.eq,
      group: stem.group ? groupIdBySlug.get(stem.group) ?? null : null,
    }));
  }
  return { tracks: mixed, groups, master: { ...master, env: toPoints(doc.master.envelope) } };
}

// The same for a version of a shared song, where a track the document doesn't
// name was removed from the mix
export function versionMixFromDoc(doc, { tracks, master, durations }) {
  const named = new Set(doc.stems.map((stem) => matchTrack(tracks, stem)?.id));
  const kept = tracks.filter((t) => named.has(t.id));
  return {
    ...mixFromDoc(doc, kept, master),
    durations: Object.fromEntries(kept.map((t) => [t.id, durations[t.id]])),
  };
}

export function applyMixDoc(doc) {
  useMixStore.setState((s) => ({ ...mixFromDoc(doc, s.tracks, s.master), collapsedGroups: {} }));
}
