import { parseMixDoc } from './mixdoc';

// A variation is a whole mix document plus who made it and why, small enough
// to travel in the link itself: no server ever stores it.
//
//   <mixer page>#song=<folder of the published song>&v=1.<deflated JSON>
//
// Pure functions only: no store, no DOM, no audio imports.

const FORMAT = '1.';
const MAX_BYTES = 2_000_000; // unpacked; a real mix is a few KB
const MAX_NAME = 60;
const MAX_NOTE = 300;

const cleanText = (x, max) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '');

async function through(stream, bytes, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      reader.cancel().catch(() => {});
      throw new Error('too big');
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

function toBase64Url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const fromBase64Url = (text) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// Tells variations apart: the same name, note and mix give the same key
function keyOf(by, note, doc) {
  let h = 0x811c9dc5; // FNV-1a
  for (const c of JSON.stringify([by, note, doc])) h = Math.imul(h ^ c.codePointAt(0), 0x01000193);
  return (h >>> 0).toString(36);
}

// A variation as read from a link or from the published list:
//
//   { by, note, from, fromKey, doc, key, entry }
//
// `from` names the variation it started from and `fromKey` is its key, when it
// didn't start from the original. `entry` is what to write to pass it on
// unchanged. Throws when the mix document is no good.
export function readVariation(data) {
  const by = cleanText(data?.by, MAX_NAME);
  const note = cleanText(data?.note, MAX_NOTE);
  const from = cleanText(data?.from, MAX_NAME);
  const fromKey = cleanText(data?.fromKey, 10) || null;
  const doc = parseMixDoc(data?.doc);
  return {
    by, note, from, fromKey, doc,
    key: keyOf(by, note, doc),
    entry: { by, note, from, ...(fromKey ? { fromKey } : {}), doc: data.doc },
  };
}

// --- variations.json, the ones kept with the song, next to its mix.json ----

export const serializeVariationList = (variations) => ({
  version: 1,
  variations: variations.map((v) => v.entry),
});

// Throws unless every entry is good: a list read in part and saved again would
// lose the rest.
export function parseVariationList(data) {
  if (data?.version !== 1 || !Array.isArray(data.variations)) throw new Error('not a list of variations');
  const byKey = new Map(data.variations.map(readVariation).map((v) => [v.key, v]));
  return [...byKey.values()];
}

// --- links ------------------------------------------------------------------

export async function packVariation({ entry }) {
  const json = JSON.stringify(entry);
  const packed = await through(new CompressionStream('deflate-raw'), new TextEncoder().encode(json));
  return FORMAT + toBase64Url(packed);
}

// Rejects, in words for the user, when the text isn't a whole variation: a
// chat may have cut the link.
export async function unpackVariation(text) {
  if (!text.startsWith(FORMAT)) throw new Error('This link was made by another version of Track Mixer');
  let data;
  try {
    const bytes = await through(
      new DecompressionStream('deflate-raw'), fromBase64Url(text.slice(FORMAT.length)), MAX_BYTES
    );
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('This link is incomplete: ask for it again, and copy all of it');
  }
  return readVariation(data);
}

// { song, v } from an address or its "#..." part; null when it names no song
export function parseLink(address) {
  const at = address.indexOf('#');
  if (at < 0) return null;
  const params = new URLSearchParams(address.slice(at + 1));
  const song = params.get('song')?.trim().replace(/\/+$/, '');
  return song ? { song, v: params.get('v')?.trim() || null } : null;
}

export function makeLink(page, song, v = null) {
  // Slashes and colons stay readable. Brackets and quotes don't: a chat may
  // take them for the end of the link.
  const readable = encodeURIComponent(song)
    .replace(/%2F/g, '/')
    .replace(/%3A/g, ':')
    .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${page.split('#')[0]}#song=${readable}${v ? `&v=${v}` : ''}`;
}

// --- what differs between two mixes ------------------------------------

const line = (points, neutral) => {
  if (!points?.length) return String(neutral);
  if (points.every((p) => p.v === points[0].v)) return String(points[0].v); // flat: only its height counts
  return JSON.stringify(points.map((p) => [p.t, p.v]));
};

const regionsOf = (lane) => JSON.stringify((lane.regions ?? [])
  .filter((r) => r.enabled !== false && r.end > r.start)
  .map((r) => [r.start, r.end, r.fade, r.shape ?? 'linear', r.mode ?? 'mute']));

const groupName = (mix, id) => mix.groups.find((g) => g.id === id)?.name ?? '';

function aspects(lane, mix) {
  return {
    level: line(lane.env, 1),
    regions: regionsOf(lane),
    EQ: JSON.stringify([lane.eq?.low ?? 0, lane.eq?.mid ?? 0, lane.eq?.high ?? 0]),
    pan: line(lane.pan, 0),
    mute: String(!!lane.mute),
    group: groupName(mix, lane.group),
  };
}

// Which aspects of a lane sound different: ['level', 'EQ', ...]; ['new'] when
// the other mix has no such lane.
export function laneChanges(lane, mix, other, otherMix) {
  if (!other) return ['new'];
  const a = aspects(lane, mix);
  const b = aspects(other, otherMix);
  return Object.keys(a).filter((key) => a[key] !== b[key]);
}

// The same text for two mixes that sound the same (solo is only for listening)
export function mixSignature(mix) {
  return JSON.stringify([
    mix.tracks.map((t) => [t.id, aspects(t, mix)]),
    mix.groups.map((g) => [g.name, aspects(g, mix)]),
    aspects(mix.master, mix),
  ]);
}
