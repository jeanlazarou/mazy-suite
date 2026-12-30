import { PerformanceData, Track } from '../types';
import { fileFromTitle } from './fileUtils';

/** A performance file's content, with what it may leave out filled in */
export const readPerformance = (data: Partial<PerformanceData> | null): PerformanceData => {
  if (!data || !Array.isArray(data.tracks)) throw new Error('Not a performance file');

  return {
    ...data,
    title: data.title ?? '',
    date: data.date ?? '',
    albums: data.albums ?? [],
    themes: data.themes ?? [],
    tracks: data.tracks.map(track => ({
      ...track,
      id: track.url,
      authors: track.authors ?? [],
    })),
  };
};

// By url first, then by title: the performance usually plays the live
// playback files while the prompter's albums point at the studio ones
export const findTrackIndex = (tracks: Track[], track: { url: string; title: string }): number => {
  const byUrl = tracks.findIndex(t => t.id === track.url);
  if (byUrl !== -1) return byUrl;
  return tracks.findIndex(t => sameTitle(t, track));
};

/** Whether the prompter's track is this one */
export const isSameTrack = (track: Track, other: { url: string; title: string }): boolean =>
  track.id === other.url || sameTitle(track, other);

const sameTitle = (a: { title: string }, b: { title: string }) =>
  fileFromTitle(a.title).toLowerCase() === fileFromTitle(b.title).toLowerCase();

/** Where the current track is once the list was changed, else the first one */
export const indexAfterChange = (before: Track[], index: number, after: Track[]): number =>
  Math.max(0, after.findIndex(track => track.id === before[index]?.id));
