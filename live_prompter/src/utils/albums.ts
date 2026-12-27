import { AlbumData, Track } from '../types';
import { DATA } from './paths';

/** The custom playlist, where an album's name is expected */
export const CUSTOM_PLAYLIST = '__custom_playlist__';

const DEFAULT_VOLUME = 85;

/** An album file's content, with what a song may leave out filled in */
export function readAlbum(data: Partial<AlbumData> | null): AlbumData {
  if (!data || !Array.isArray(data.playlist)) throw new Error('Not an album file');

  const playlist = data.playlist.map((track: Track) => ({
    ...track,
    authors: track.authors ?? [],
    volume: track.volume ?? DEFAULT_VOLUME,
  }));
  return { ...data, title: data.title ?? '', playlist };
}

export async function fetchAlbum(name: string): Promise<AlbumData> {
  const response = await fetch(`${DATA}/${name}.json`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return readAlbum(await response.json());
}
