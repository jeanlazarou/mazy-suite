import { useMixStore, MASTER_ID } from './store';
import { mixSignature } from '../model/variation';
import { uid } from '../actions/ids';

// The versions of a shared song: the published mix ("original"), variations
// received by link, and the user's own. The store holds the active one live;
// the others wait in `versions` as snapshots, with their own undo history.
//
//   { id, kind: 'original' | 'received' | 'mine', by, note, from, fromKey, mix,
//     past, future, sentSignature, variation }
//
// `variation` is what its link carries (readVariation's shape): none for the
// original, and for one's own, the last link made.
//
// The original and the received ones never change: the first edit made on one
// starts a version of the user's own.

const pickMix = (s) => ({ tracks: s.tracks, groups: s.groups, master: s.master, durations: s.durations });

export const makeVersion = (kind, mix, { by = '', note = '', from = '', fromKey = null, variation = null } = {}) => ({
  id: uid('ver'), kind, by, note, from, fromKey, mix, past: [], future: [], sentSignature: null, variation,
});

export const versionLabel = (v) =>
  v.kind === 'original' ? 'Original' : v.by || (v.kind === 'mine' ? 'Yours' : 'Variation');

// id -> label, numbered when several have the same: Ana, Ana 2
export const versionLabels = (versions) => {
  const seen = new Map();
  return new Map(versions.map((v) => {
    const label = versionLabel(v);
    const nth = (seen.get(label) ?? 0) + 1;
    seen.set(label, nth);
    return [v.id, nth > 1 ? `${label} ${nth}` : label];
  }));
};

// Label of the version a variation started from; '' for the original
export const parentLabel = (versions, { from, fromKey }) => {
  const parent = fromKey && versions.find((v) => v.variation?.key === fromKey);
  if (parent) return versionLabels(versions).get(parent.id);
  return from === 'Original' ? '' : from;
};

export const selectActiveVersion = (s) => s.versions.find((v) => v.id === s.activeVersion) ?? null;
export const selectOriginal = (s) => s.versions.find((v) => v.kind === 'original') ?? null;

// The original's lane matching one of the active version, to compare them.
// Tracks keep their id in all versions; groups are matched by name.
export const originalLane = (s, lane) => {
  const mix = selectOriginal(s)?.mix;
  if (!mix) return null;
  if (lane.id === MASTER_ID) return mix.master;
  return (lane.isGroup ? mix.groups.find((g) => g.name === lane.name) : mix.tracks.find((t) => t.id === lane.id)) ?? null;
};

// The versions with the active one's live state put back in it
export const settledVersions = (s) => s.versions.map((v) =>
  v.id === s.activeVersion && v.kind === 'mine'
    ? { ...v, mix: pickMix(s), past: s.past, future: s.future }
    : v);

// State changes that show another version, keeping what is only for
// listening: solo, position, zoom
export const showVersion = (s, id) => {
  const versions = settledVersions(s);
  const target = versions.find((v) => v.id === id);
  const solo = new Set(s.tracks.filter((t) => t.solo).map((t) => t.id));
  return {
    versions,
    activeVersion: id,
    previousVersion: s.activeVersion,
    tracks: target.mix.tracks.map((t) => (!!t.solo === solo.has(t.id) ? t : { ...t, solo: solo.has(t.id) })),
    groups: target.mix.groups,
    master: target.mix.master,
    durations: target.mix.durations,
    past: target.past,
    future: target.future,
    selection: null,
    collapsedGroups: {},
  };
};

// The variations that can be kept with the song: those kept already, then the
// ones received, and one's own when its link is up to date
export const keepableVariations = (s) => {
  const byKey = new Map(s.published.map((v) => [v.key, v]));
  for (const v of settledVersions(s)) {
    if (!v.variation || byKey.has(v.variation.key)) continue;
    if (v.kind === 'mine' && mixSignature(v.mix) !== v.sentSignature) continue;
    byKey.set(v.variation.key, v.variation);
  }
  return [...byKey.values()];
};

export const hasUnsentChanges = (s) =>
  settledVersions(s).some((v) => v.kind === 'mine' && mixSignature(v.mix) !== v.sentSignature);

useMixStore.subscribe((s, before) => {
  if (!s.shared || s.activeVersion !== before.activeVersion) return;
  if (s.tracks === before.tracks && s.groups === before.groups && s.master === before.master) return;
  const active = selectActiveVersion(s);
  if (!active) return;

  if (active.kind !== 'mine') {
    if (mixSignature(s) === mixSignature(active.mix)) return; // solo, or a point not moved yet
    const mine = { ...makeVersion('mine', pickMix(s), {
      from: versionLabel(active), fromKey: active.variation?.key ?? null,
    }), source: active.id };
    useMixStore.setState({
      versions: [...s.versions, mine], activeVersion: mine.id, previousVersion: active.id,
    });
  } else if (!s.past.length && !active.sentSignature) {
    // undone back to where it started: there is nothing of the user's own left
    const source = s.versions.find((v) => v.id === active.source);
    if (!source || mixSignature(s) !== mixSignature(source.mix)) return;
    useMixStore.setState({
      versions: s.versions.filter((v) => v !== active), activeVersion: source.id, previousVersion: null,
    });
  }
});
