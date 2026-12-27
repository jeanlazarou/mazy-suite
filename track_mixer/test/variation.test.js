import { describe, it, expect } from 'vitest';
import { serializeMix } from '../src/model/mixdoc';
import {
  laneChanges, makeLink, mixSignature, packVariation, parseLink, parseVariationList, readVariation,
  serializeVariationList, unpackVariation,
} from '../src/model/variation';

const track = (id, over = {}) => ({
  id, name: id, fileName: `${id}.mp3`, env: [], regions: [], pan: [], mute: false, solo: false,
  eq: { low: 0, mid: 0, high: 0 }, group: null, ...over,
});
const mix = (tracks, over = {}) => ({ tracks, groups: [], master: { id: 'master', env: [], regions: [] }, ...over });
const doc = serializeMix(mix([track('drums', { mute: true, env: [{ id: 'a', t: 1.5, v: 0.4 }] }), track('voix é')]));

describe('a variation in a link', () => {
  it('comes back whole, whatever the characters', async () => {
    const packed = await packVariation(readVariation({ by: ' Zoë  B. ', note: 'less drums\n“softer” 🎷 & more', from: 'Original', doc }));
    expect(packed).toMatch(/^1\.[\w-]+$/);
    const back = await unpackVariation(packed);
    expect(back).toMatchObject({ by: 'Zoë B.', note: 'less drums “softer” 🎷 & more', from: 'Original' });
    expect(back.doc.tracks.drums).toMatchObject({ mute: true, envelope: [[1.5, 0.4]] });
    expect(back.doc.stems.map((s) => s.file)).toEqual(['drums.mp3', 'voix é.mp3']);
  });

  it('says so when it was cut, altered or made by another version', async () => {
    const packed = await packVariation(readVariation({ by: 'A', doc }));
    await expect(unpackVariation(packed.slice(0, -12))).rejects.toThrow('incomplete');
    await expect(unpackVariation('1.***')).rejects.toThrow('incomplete');
    await expect(unpackVariation(`2${packed.slice(1)}`)).rejects.toThrow('another version');
  });

  it('refuses one that unpacks to something huge', async () => {
    const packed = await packVariation({ entry: { by: 'A', doc: { ...doc, junk: 'x'.repeat(3_000_000) } } });
    await expect(unpackVariation(packed)).rejects.toThrow('incomplete');
  });
});

describe('the list kept with a song', () => {
  const ana = readVariation({ by: 'Ana', note: 'softer', from: 'Original', doc });
  const bo = readVariation({ by: 'Bo', note: '', from: 'Ana', fromKey: ana.key, doc });

  it('comes back the same, and still knows who started from whom', () => {
    const file = JSON.parse(JSON.stringify(serializeVariationList([ana, bo])));
    const back = parseVariationList(file);
    expect(back).toEqual([ana, bo]);
    expect(back[1].fromKey).toBe(back[0].key);
    expect(serializeVariationList(back)).toEqual(file);
  });

  it('has the same key as the link of the same variation, and another otherwise', async () => {
    expect((await unpackVariation(await packVariation(ana))).key).toBe(ana.key);
    expect(new Set([ana.key, bo.key, readVariation({ by: 'Ana', note: 'softer!', doc }).key]).size).toBe(3);
  });

  it('reads links and entries made before keys existed', () => {
    expect(readVariation({ by: 'Bo', note: '', from: 'Ana', doc })).toMatchObject({ from: 'Ana', fromKey: null });
  });

  it('keeps one of two identical entries, and refuses a list with a bad one', () => {
    const { entry } = ana;
    expect(parseVariationList({ version: 1, variations: [entry, entry] })).toHaveLength(1);
    expect(() => parseVariationList({ version: 1, variations: [entry, { by: 'x' }] })).toThrow();
    expect(() => parseVariationList({ version: 2, variations: [] })).toThrow();
  });
});

describe('links', () => {
  it('survive any folder name', () => {
    for (const song of ['/songs/her-song', '/my songs/a (b) #1 & c+d', '/x/100%25 é', 'https://a.example/s']) {
      const link = makeLink('https://b.example/mixer/?x=1#old', song, '1.abc_-');
      expect(link).toMatch(/^https:\/\/b\.example\/mixer\/\?x=1#song=[^\s()']+$/);
      expect(parseLink(link)).toEqual({ song, v: '1.abc_-' });
    }
  });

  it('are told from other addresses', () => {
    expect(parseLink('https://b.example/mixer/')).toBeNull();
    expect(parseLink('#v=1.abc')).toBeNull();
    expect(parseLink('#song=/s/')).toEqual({ song: '/s', v: null });
  });
});

describe('laneChanges', () => {
  const a = track('a');
  const from = mix([a]);
  const changes = (over) => laneChanges({ ...a, ...over }, mix([{ ...a, ...over }]), a, from);

  it('names what sounds different', () => {
    expect(changes({ mute: true, eq: { low: 2, mid: 0, high: 0 } })).toEqual(['EQ', 'mute']);
    expect(changes({ env: [{ id: 'p', t: 0, v: 0.5 }], pan: [{ id: 'q', t: 0, v: -1 }] })).toEqual(['level', 'pan']);
    expect(changes({ regions: [{ id: 'r', start: 1, end: 2, fade: 0.1 }] })).toEqual(['regions']);
  });

  it('ignores what does not: ids, solo, a flat line, a switched-off region', () => {
    expect(changes({
      solo: true,
      env: [{ id: 'p', t: 3, v: 1 }, { id: 'q', t: 9, v: 1 }],
      regions: [{ id: 'r', start: 1, end: 2, fade: 0.1, enabled: false }],
    })).toEqual([]);
  });

  it('compares groups by name, and marks a lane the other mix lacks', () => {
    const inGroup = (id) => mix([{ ...a, group: id }], { groups: [{ id, name: 'Voices', env: [], regions: [] }] });
    const [one, two] = [inGroup('g1'), inGroup('g2')];
    expect(laneChanges(one.tracks[0], one, two.tracks[0], two)).toEqual([]);
    expect(laneChanges(one.tracks[0], one, a, from)).toEqual(['group']);
    expect(laneChanges(one.groups[0], one, undefined, from)).toEqual(['new']);
    expect(mixSignature(one)).toBe(mixSignature(two));
    expect(mixSignature(one)).not.toBe(mixSignature(from));
  });
});
