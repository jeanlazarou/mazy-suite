import { useMixStore } from '../state/store';
import { serializeMix } from '../model/mixdoc';
import { makeLink, mixSignature, packVariation, readVariation } from '../model/variation';
import { selectActiveVersion } from '../state/versions';

// The link to the version shown: the song's own for the original, else one
// that carries the variation. The address bar gets it too, so that a reload
// comes back to it. For the user's own, `by` and `note` are what they typed.
export const makeVersionLink = async (typed = {}) => {
  const s = useMixStore.getState();
  const active = selectActiveVersion(s);
  let packed = null;
  if (active.kind === 'received') {
    packed = await packVariation(active.variation);
  } else if (active.kind === 'mine') {
    const { tracks, groups, master, song, markersSource } = s;
    const variation = readVariation({
      by: active.by, note: active.note, ...typed, from: active.from, fromKey: active.fromKey,
      doc: serializeMix({ tracks, groups, master, song, markersSource }),
    });
    packed = await packVariation(variation);
    const { by, note } = variation;
    const sentSignature = mixSignature(s);
    useMixStore.setState((now) => ({
      versions: now.versions.map((v) => (v.id === active.id ? { ...v, by, note, sentSignature, variation } : v)),
    }));
  }
  const link = makeLink(window.location.href, s.shared.dir, packed);
  window.history.replaceState(null, '', link);
  return link;
};
