import { describe, expect, it } from 'vitest';
import { Lyric, Track } from '../src/types';
import { gridCells } from '../src/utils/gridCells';
import { toHSL } from '../src/utils/hsl';
import { parseSRT } from '../src/utils/lyricsUtils';
import { findTrackIndex, indexAfterChange, isSameTrack, readPerformance } from '../src/utils/performance';

const track = (title: string, url = `/live/${title}.mp3`) => ({ id: url, url, title }) as Track;

describe('lyrics', () => {
  const srt = '1\n00:00:01,500 --> 00:00:02,000\nfirst\n\n2\n00:01:00,000 --> 00:01:02,250\ntwo\nlines\n';
  const lyrics = [{ start: 1.5, end: 2, text: 'first' }, { start: 60, end: 62.25, text: 'two lines' }];

  it('reads times and words, also on two lines', () => {
    expect(parseSRT(srt)).toEqual(lyrics);
  });

  it('reads Windows line endings and extra blank lines the same', () => {
    expect(parseSRT(srt.replace(/\n/g, '\r\n'))).toEqual(lyrics);
    expect(parseSRT(srt.replace('\n\n', '\n\n\n\n'))).toEqual(lyrics);
  });

  it('skips what has no words or no times', () => {
    expect(parseSRT('0\n00:00:00,000 --> 00:00:01,000\n\n\n' + srt)).toEqual(lyrics);
    expect(parseSRT('')).toEqual([]);
    expect(parseSRT('not lyrics')).toEqual([]);
  });
});

describe('performance files', () => {
  it('fills in what a file leaves out', () => {
    const data = readPerformance({ tracks: [{ url: '/a.mp3', title: 'A' }] as Track[] });
    expect(data.albums).toEqual([]);
    // Unset isn't 0: the default animation then shows everything at once
    expect(data.tracks[0].animationDelay).toBeUndefined();
    expect(data.tracks[0]).toMatchObject({ id: '/a.mp3', authors: [] });
  });

  it('refuses a file that is not a performance', () => {
    expect(() => readPerformance(null)).toThrow();
    expect(() => readPerformance({ title: 'An album' })).toThrow();
  });
});

describe('the current track', () => {
  const tracks = [track('One'), track('Two*'), track('Three')];

  it("is the prompter's, by url, else by title without its marks", () => {
    expect(findTrackIndex(tracks, { url: '/live/Three.mp3', title: 'other' })).toBe(2);
    expect(findTrackIndex(tracks, { url: '/studio/two.mp3', title: 'two' })).toBe(1);
    expect(findTrackIndex(tracks, { url: '/x.mp3', title: 'Four' })).toBe(-1);
  });

  it('is recognised on its own the same way', () => {
    expect(isSameTrack(tracks[2], { url: '/live/Three.mp3', title: 'other' })).toBe(true);
    expect(isSameTrack(tracks[1], { url: '/studio/two.mp3', title: 'two' })).toBe(true);
    expect(isSameTrack(tracks[0], { url: '/studio/two.mp3', title: 'two' })).toBe(false);
  });

  it('stays the same when the list changes, else is the first', () => {
    expect(indexAfterChange(tracks, 2, [tracks[2], tracks[0]])).toBe(0);
    expect(indexAfterChange(tracks, 0, [tracks[2], tracks[0]])).toBe(1);
    expect(indexAfterChange(tracks, 2, [tracks[0]])).toBe(0);
    expect(indexAfterChange([], 0, tracks)).toBe(0);
    expect(indexAfterChange(tracks, 1, [])).toBe(0);
  });
});

describe('the grid', () => {
  const song = (...texts: string[]): Lyric[] => texts.map((text, i) => ({ start: i, end: i + 1, text }));

  it('repeats a short song to fill the cells', () => {
    expect(gridCells(song('a', 'b', 'a'), 2, 2)).toEqual({ cells: ['a', 'b', 'a', 'a'], rows: 2 });
  });

  it('shows each line once when the song is too long', () => {
    expect(gridCells(song('a', 'b', 'a', 'c', 'd'), 2, 2)).toEqual({ cells: ['a', 'b', 'c', 'd'], rows: 2 });
  });

  it('adds rows until every line has a cell', () => {
    const lines = Array.from({ length: 41 }, (_, i) => `line ${i}`);
    const { cells, rows } = gridCells(song(...lines), 4, 7);
    expect(rows).toBe(11);
    expect(cells).toHaveLength(44);
    expect(new Set(cells).size).toBe(41);
  });

  it('is empty without lyrics', () => {
    expect(gridCells([], 4, 7).cells).toEqual([]);
  });
});

describe('colours for Layer pictures', () => {
  it('turns the colours of themes into hue, saturation and lightness', () => {
    expect(toHSL('#ff0000')).toEqual({ hue: 0, sat: 100, light: 50 });
    expect(toHSL('#00FFFF')).toEqual({ hue: 180, sat: 100, light: 50 });
    expect(toHSL('#8B4513')).toEqual({ hue: 25, sat: 75.9, light: 31 });
    expect(toHSL('#ff00bf').hue).toBe(315.1);
    expect(toHSL('#808080')).toEqual({ hue: 0, sat: 0, light: 50.2 });
    expect(toHSL('black')).toEqual({ hue: 0, sat: 0, light: 0 });
  });
});
