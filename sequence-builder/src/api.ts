/**
 * Reading the suite's albums.
 *
 * Run on its own, the app serves the suite's data at ./data and its audio at
 * ./music/files (symlinks made by scripts/link_data.sh). On the suite's demo
 * site the apps live one folder down and share the site's /data and /music,
 * so they are at ../ instead. Which one is found out once, from where
 * albums.json answers.
 */

import { fetchPatiently, mapLimit } from './fetching';
import { Album, Playlist, RawPlaylist } from './types';

interface AlbumEntry {
  name: string;
  image?: string;
  color?: string;
}

let rootPromise: Promise<string> | null = null;

async function answersJson(url: string): Promise<boolean> {
  try {
    const response = await fetchPatiently(url);
    // a dev server answers a missing file with the app's index.html
    return !/^\s*</.test(await response.text());
  } catch {
    return false;
  }
}

function dataRoot(): Promise<string> {
  rootPromise ??= answersJson('./data/albums.json').then(async (here) => {
    if (here) return '.';
    return (await answersJson('../data/albums.json')) ? '..' : '.';
  });
  return rootPromise;
}

// encodeURI, as the player does, so commas and the like stay as they are:
// some servers (Vite's among them) do not decode "%2C" and miss the file.
// '#' and '?' would end the path, so they are encoded too.
const encodePath = (path: string) => encodeURI(path).replace(/#/g, '%23').replace(/\?/g, '%3F');

/**
 * A track url is used as the album writes it, as the player does: it is
 * already right for the page — "/music/files/Album/Song.mp3" from the server
 * root, or "../music/files/..." once the demo site rewrote it relative to the
 * app. Not rebased on the data root: the audio need not sit next to the data
 * (a site serving /music/sequence/ and /music/files/ has no
 * /music/music/files). Paths are human-readable and hold spaces, so they are
 * encoded (encodePath).
 */
function audioUrl(url: string): string {
  if (/^https?:\/\//.test(url)) return url;
  return encodePath(url);
}

async function fetchJson<T>(url: string): Promise<T> {
  return (await fetchPatiently(url)).json();
}

/** The suite's albums, and the names of those that could not be read */
export async function loadAlbums(): Promise<{ albums: Album[]; unread: string[] }> {
  const root = await dataRoot();
  const entries = await fetchJson<AlbumEntry[]>(`${root}/data/albums.json`);

  const unread: string[] = [];
  const albums = await mapLimit(entries, 6, async ({ name, image, color }): Promise<Album | null> => {
    try {
      const raw = await fetchJson<RawPlaylist>(`${root}/data/${encodeURIComponent(name)}.json`);
      return {
        name,
        title: raw.title,
        trackCount: raw.playlist.length,
        cover: `${root}/data/${encodeURIComponent(name)}.${image ?? 'jpg'}`,
        color
      };
    } catch (error) {
      console.warn(`Skipping album ${name}:`, error);
      unread.push(name);
      return null;
    }
  });

  return { albums: albums.filter((a): a is Album => a !== null), unread };
}

export async function loadAlbum(name: string): Promise<Playlist> {
  const root = await dataRoot();
  const raw = await fetchJson<RawPlaylist>(`${root}/data/${encodeURIComponent(name)}.json`);

  return {
    title: raw.title,
    tracks: raw.playlist.map(track => ({
      ...track,
      sourceUrl: track.url,
      url: audioUrl(track.url)
    }))
  };
}
