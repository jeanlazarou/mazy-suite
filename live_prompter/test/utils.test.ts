import { describe, expect, it } from 'vitest';
import { readAlbum } from '../src/utils/albums';
import { isTypingTarget } from '../src/utils/keyboard';
import { getLyricFileName, parseSRT } from '../src/utils/srtParser';

describe('lyrics', () => {
  const srt = '1\n00:00:01,500 --> 00:00:02,000\nfirst\n\n2\n00:01:00,000 --> 00:01:02,250\ntwo\nlines\n';

  it('reads times and words', () => {
    expect(parseSRT(srt)).toEqual([
      { id: 1, startTime: 1.5, endTime: 2, text: 'first' },
      { id: 2, startTime: 60, endTime: 62.25, text: 'two lines' },
    ]);
  });

  it('reads Windows line endings and extra blank lines the same', () => {
    expect(parseSRT(srt.replace(/\n/g, '\r\n'))).toEqual(parseSRT(srt));
    expect(parseSRT(srt.replace('\n\n', '\n\n \n\n'))).toEqual(parseSRT(srt));
  });

  it('skips a cue without words', () => {
    expect(parseSRT('1\n00:00:01,000 --> 00:00:02,000\n\n' + srt).map(l => l.text)).toEqual(['first', 'two lines']);
  });

  it('strips the marks at the end of a title', () => {
    expect(getLyricFileName('Song*+')).toBe('Song');
  });
});

describe('albums', () => {
  it('fills in what a song leaves out', () => {
    const { playlist } = readAlbum({ title: 'A', playlist: [{ url: '/a.mp3', title: 'a' }] } as never);
    expect(playlist[0]).toMatchObject({ authors: [], volume: 85 });
  });

  it('refuses a file that is not an album', () => {
    expect(() => readAlbum(null)).toThrow();
    expect(() => readAlbum({ title: 'A' })).toThrow();
  });
});

describe('shortcuts', () => {
  it('stay on over the volume slider, off where one types', () => {
    expect(isTypingTarget({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(isTypingTarget({ tagName: 'BODY' })).toBe(false);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(isTypingTarget({ tagName: 'TEXTAREA', type: 'textarea' })).toBe(true);
  });
});
