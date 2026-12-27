import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveLyricsPath } from '../src/DataPathHelper';
import {
  albumFromHash, albumHash, fetchText, formatByline, formatPeriod, formatTrackCount, mapLimit, parseSrt
} from '../src/library';

const srt = (...lines: string[]) =>
  lines.map((text, i) => `${i + 1}\n00:00:0${i},000 --> 00:00:0${i},900\n${text}\n`).join('\n');

describe('lyrics', () => {
  it('keeps lines that are only a number', () => {
    expect(parseSrt(srt('count', '42', '2022', 'now'))).toEqual(['count', '42', '2022', 'now']);
    expect(parseSrt(srt('one\n2\nthree'))).toEqual(['one', '2', 'three']);
  });

  it('keeps a line sung several times in a row once', () => {
    expect(parseSrt(srt('la', 'la', 'lo', 'la'))).toEqual(['la', 'lo', 'la']);
  });

  it('reads Windows line endings and a byte order mark', () => {
    expect(parseSrt('\ufeff' + srt('one', '2').replace(/\n/g, '\r\n'))).toEqual(['one', '2']);
  });

  it('finds the file of any title', () => {
    expect(resolveLyricsPath('../data', 'Some Song*')).toBe('../data/lyrics/Some%20Song.srt');
    expect(resolveLyricsPath('../data', 'What? #1+')).toBe('../data/lyrics/What%3F%20%231.srt');
    expect(resolveLyricsPath('../data', '$5, 100%')).toBe('../data/lyrics/$5,%20100%25.srt');
  });
});

describe('what the cards say', () => {
  const track = { url: '', title: 'T', volume: 1 };

  it('leaves out what an album or a song lacks', () => {
    expect(formatPeriod({ from: '2015', to: '2016' })).toBe('2015 - 2016');
    expect(formatPeriod({ from: '2015', to: '2015' })).toBe('2015');
    expect(formatPeriod(undefined)).toBe('');
    expect([0, 1, 2].map(formatTrackCount)).toEqual(['0 tracks', '1 track', '2 tracks']);
    expect(formatByline({ ...track, authors: ['A', 'B'], creationDate: '2020' })).toBe('By: A, B • 2020');
    expect(formatByline({ ...track, authors: ['A'] })).toBe('By: A');
    expect(formatByline({ ...track, creationDate: '2020' })).toBe('2020');
    expect(formatByline(track)).toBe('');
  });

  it('reads the album from the address', () => {
    expect(albumFromHash(albumHash('été #1'))).toBe('été #1');
    expect(albumFromHash('')).toBe('');
    expect(albumFromHash('#%')).toBe('');
  });
});

describe('asking the server', () => {
  afterEach(() => vi.unstubAllGlobals());

  const answers = (...list: [number, string][]) => {
    const fetch = vi.fn(async () => {
      const [status, body] = list.length > 1 ? list.shift()! : list[0];
      return new Response(body, { status });
    });
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('tells a missing file from one that failed', async () => {
    answers([404, '']);
    expect(await fetchText('x')).toBeNull();
    answers([200, '<!doctype html>\n<html lang="en">']);
    expect(await fetchText('x')).toBeNull();
    answers([500, '']);
    await expect(fetchText('x')).rejects.toThrow('500');
  });

  it('asks a busy server again, then gives up', async () => {
    const fetch = answers([429, ''], [503, ''], [200, 'here']);
    expect(await fetchText('x', [5, 5])).toBe('here');
    expect(fetch).toHaveBeenCalledTimes(3);
    answers([429, '']);
    await expect(fetchText('x', [5, 5])).rejects.toThrow('429');
  });

  it('runs a few requests at a time and keeps the order', async () => {
    let running = 0, most = 0;
    const result = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
      most = Math.max(most, ++running);
      await new Promise(resolve => setTimeout(resolve, n));
      running--;
      return n * 10;
    });
    expect(result).toEqual([50, 10, 40, 20, 30]);
    expect(most).toBe(2);
  });
});
