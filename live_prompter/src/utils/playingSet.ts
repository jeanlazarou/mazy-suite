import { Track } from '../types';
import { CUSTOM_PLAYLIST } from './albums';

export interface SetItem {
  id: string;
  track: Track;
}

/**
 * The songs being played, which Previous and Next follow. Not the album shown
 * in the sidebar: one can look at another album while a song plays.
 */
export interface PlayingSet {
  source: string; // album name or CUSTOM_PLAYLIST
  items: SetItem[];
  index: number;
  track: Track; // the song loaded, even once removed from the list
  removed: boolean; // if so, `index` is where the next song now is
}

/** Enough to find the song again after a reload */
export interface SavedSong {
  source: string;
  id: string;
  url: string;
}

export function albumItems(playlist: Track[]): SetItem[] {
  return playlist.map((track, index) => ({ id: `${index}-${track.url}`, track }));
}

export function startSet(source: string, items: SetItem[], index: number): PlayingSet | null {
  const item = items[index];
  return item ? { source, items, index, track: item.track, removed: false } : null;
}

const nextIndex = ({ index, removed }: PlayingSet) => (removed ? index : index + 1);

/** The set on its next (1) or previous (-1) song, going round at both ends */
export function step(set: PlayingSet, direction: 1 | -1): PlayingSet | null {
  const index = direction === 1 ? nextIndex(set) : set.index - 1;
  const last = set.items.length - 1;
  return startSet(set.source, set.items, index < 0 ? last : index > last ? 0 : index);
}

/** The song to announce, none after the last one */
export function upcomingTrack(set: PlayingSet): Track | null {
  return set.items[nextIndex(set)]?.track ?? null;
}

/** The set once its list was changed: songs added, removed or moved */
export function withItems(set: PlayingSet, items: SetItem[]): PlayingSet {
  const position = (item: SetItem) => items.findIndex(({ id }) => id === item.id);

  if (!set.removed) {
    const index = position(set.items[set.index]);
    if (index !== -1) return { ...set, items, index };
  }

  // The song isn't in the list any more: go on with the first of those that
  // came after it, else right after the last of those that came before
  const after = set.items.slice(nextIndex(set)).map(position).find(index => index !== -1);
  const before = set.items.slice(0, set.index).map(position).reverse().find(index => index !== -1);
  return { ...set, items, removed: true, index: after ?? (before ?? -1) + 1 };
}

export function savedSong({ source, items, index }: PlayingSet): SavedSong {
  return { source, id: items[index].id, url: items[index].track.url };
}

export function restoreSet(saved: SavedSong, items: SetItem[]): PlayingSet | null {
  const byId = items.findIndex(({ id }) => id === saved.id);
  // An album may have been reordered since. A custom playlist's ids are
  // stable: not there means removed, and the same song elsewhere isn't it.
  const index = byId !== -1 || saved.source === CUSTOM_PLAYLIST
    ? byId
    : items.findIndex(({ track }) => track.url === saved.url);
  return startSet(saved.source, items, index);
}
