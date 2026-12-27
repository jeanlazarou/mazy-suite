import { useMixStore } from '../state/store';
import { engine } from '../audio/engine';
import { fetchPatiently, mapLimit } from '../fetching';
import { parseMixDoc } from '../model/mixdoc';
import { parseVariationList } from '../model/variation';
import { parseSrtMarkers } from '../model/srt';
import { clearHistory } from '../state/history';
import { makeVersion } from '../state/versions';
import { addTrack, TRACK_COLORS } from './add_track';
import { versionMixFromDoc } from './apply_mix_doc';
import { addVariation } from './add_variation';
import { showToast } from './show_toast';

const STEMS_AT_ONCE = 3;

// Asked again each time: the browser's copy may be older than the last upload
const FRESH = { cache: 'no-cache' };

// some servers answer a missing file with a page
const isPage = (text) => /^\s*</.test(text);

// The variations kept with the song. Only a file that isn't there means none:
// any other trouble is told, or saving the list again would lose them.
async function loadVariationList(url) {
  try {
    const text = await (await fetchPatiently(url, FRESH)).text();
    return { published: isPage(text) ? [] : parseVariationList(JSON.parse(text)), listError: null };
  } catch (error) {
    if (error.status === 404 || error.status === 410) return { published: [], listError: null };
    console.error(error);
    return { published: [], listError: error.message };
  }
}

// Open a published song: a folder with its stems and the mix.json naming
// them, both served as plain files. With `packed`, also the variation the
// link carries, shown first.
export const openSharedSong = async ({ song, v: packed }) => {
  const dir = new URL(`${song}/`, window.location.href);
  // '#' and '?' would end the path; the rest is encoded by URL itself
  const file = (name) => new URL(name.replace(/%/g, '%25').replace(/#/g, '%23').replace(/\?/g, '%3F'), dir).href;

  useMixStore.setState({ loading: { title: '', done: 0, total: 0 }, loadError: null });
  try {
    if (!/^https?:$/.test(dir.protocol)) throw new Error('not a web address');
    const text = await (await fetchPatiently(file('mix.json'), FRESH)).text();
    if (isPage(text)) throw new Error('there is no mix.json in that folder');
    const doc = parseMixDoc(JSON.parse(text));
    const title = doc.song?.title ?? decodeURIComponent(dir.pathname.split('/').at(-2) ?? '');
    const stems = doc.stems.filter((s) => s.file);
    useMixStore.setState({ loading: { title, done: 0, total: stems.length } });

    const list = loadVariationList(file('variations.json'));
    const missing = [];
    const buffers = await mapLimit(stems, STEMS_AT_ONCE, async (stem) => {
      try {
        return await engine.decode(await (await fetchPatiently(file(stem.file))).arrayBuffer());
      } catch (error) {
        console.error(error);
        missing.push(stem.file);
        return null;
      } finally {
        useMixStore.setState((s) => ({ loading: { ...s.loading, done: s.loading.done + 1 } }));
      }
    });
    if (missing.length === stems.length) throw new Error('none of its stems could be loaded');

    stems.forEach((stem, i) => {
      if (!buffers[i]) return;
      addTrack({
        name: stem.file.replace(/\.\w+$/, ''),
        color: TRACK_COLORS[i % TRACK_COLORS.length],
        buffer: buffers[i],
        fileName: stem.file,
      });
    });

    const loaded = useMixStore.getState();
    const mix = versionMixFromDoc(doc, loaded);
    const original = makeVersion('original', mix);
    const { published, listError } = await list;
    const kept = published
      .map((variation) => makeVersion('received', versionMixFromDoc(variation.doc, loaded), { ...variation, variation }))
      .filter((v) => v.mix.tracks.length);
    useMixStore.setState({
      ...mix,
      song: { album: doc.song?.album ?? null, title },
      shared: { dir: song, title },
      versions: [original, ...kept],
      published,
      listError,
      activeVersion: original.id,
    });
    clearHistory();

    if (doc.markersSource) {
      try {
        const markers = parseSrtMarkers(await (await fetchPatiently(file(doc.markersSource))).text());
        if (markers.length) useMixStore.setState({ markers, markersSource: doc.markersSource });
      } catch {
        // the song works without its markers
      }
    }
    if (missing.length) showToast(`Could not load ${missing.join(', ')}`);
    else if (listError) showToast('The variations kept with this song could not be loaded');
    if (packed) await addVariation(packed);
  } catch (error) {
    console.error(error);
    useMixStore.setState({ loadError: `The song at ${dir.href} could not be opened: ${error.message}` });
  } finally {
    useMixStore.setState({ loading: null });
  }
};
