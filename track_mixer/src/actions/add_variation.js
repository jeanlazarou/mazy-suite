import { useMixStore } from '../state/store';
import { mixSignature, unpackVariation } from '../model/variation';
import { makeVersion, selectOriginal, settledVersions } from '../state/versions';
import { versionMixFromDoc } from './apply_mix_doc';
import { switchVersion } from './switch_version';
import { showToast } from './show_toast';

// Add the variation a link carries to the versions of the open song, and
// show it. One that is already there is only shown.
export const addVariation = async (packed) => {
  try {
    const variation = await unpackVariation(packed);
    const { by, note, from, fromKey, doc } = variation;
    const s = useMixStore.getState();
    // all the song's tracks, whatever the active version removed
    const mix = versionMixFromDoc(doc, selectOriginal(s).mix);
    if (!mix.tracks.length) throw new Error('This variation is of another song');

    const signature = mixSignature(mix);
    const known = settledVersions(s).find((v) => v.by === by && v.note === note && mixSignature(v.mix) === signature);
    if (known) {
      switchVersion(known.id);
      return true;
    }
    const version = makeVersion('received', mix, { by, note, from, fromKey, variation });
    useMixStore.setState({ versions: [...s.versions, version] });
    switchVersion(version.id);
    return true;
  } catch (error) {
    showToast(error.message);
    return false;
  }
};
