export interface Album {
  name: string;
  color?: string;
  image?: string;
  displayColor?: string;
}

export interface Period {
  from?: string;
  to?: string;
}

export interface Track {
  url: string;
  title: string;
  creationDate?: string;
  authors?: string[];
  volume: number;
}

export interface AlbumData {
  title: string;
  period?: Period;
  playlist: Track[];
}

/** What a card shows: the lines, or why there are none */
export type Lyrics = string[] | 'loading' | 'missing' | 'failed';

const RETRY_WAITS = [1000, 2000, 4000, 8000];
let pausedUntil = 0;

/**
 * The text of a file, or null when there is no such file. A server that
 * answers "too many requests" is asked again later, by every request at once.
 */
export async function fetchText(url: string, waits = RETRY_WAITS): Promise<string | null> {
  for (let attempt = 0; ; attempt++) {
    while (pausedUntil > Date.now()) {
      const wait = pausedUntil - Date.now();
      await new Promise(resolve => setTimeout(resolve, wait));
    }

    const response = await fetch(url);

    if ((response.status === 429 || response.status === 503) && attempt < waits.length) {
      pausedUntil = Math.max(pausedUntil, Date.now() + waits[attempt]);
      continue;
    }
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);

    const text = await response.text();
    // Vite's servers answer with the app's own page when a file doesn't exist
    return isHtml(text) ? null : text;
  }
}

export async function fetchJson<T>(url: string): Promise<T> {
  const text = await fetchText(url);
  if (text === null) throw new Error(`${url} not found`);
  return JSON.parse(text);
}

export const isHtml = (text: string) => /^\s*<(!doctype|html)/i.test(text);

/** Runs `work` on every item, at most `limit` at a time; results in order */
export async function mapLimit<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** The words of an SRT file. A line sung several times in a row is kept once, on purpose. */
export function parseSrt(content: string): string[] {
  const lines = content.split('\n').map(line => line.trim());
  const isTiming = (line?: string) => /^\d+:\d+.*-->/.test(line ?? '');

  return lines
    // a number alone is a cue's index only when its timing follows
    .filter((line, i) => line !== '' && !isTiming(line) && !(/^\d+$/.test(line) && isTiming(lines[i + 1])))
    .filter((line, i, kept) => line !== kept[i - 1]);
}

export function formatPeriod(period?: Period): string {
  const dates = [period?.from, period?.to].filter(Boolean);
  return [...new Set(dates)].join(' - ');
}

export const formatTrackCount = (count: number) => `${count} ${count === 1 ? 'track' : 'tracks'}`;

export const formatByline = ({ authors, creationDate }: Track) =>
  [authors?.length && `By: ${authors.join(', ')}`, creationDate].filter(Boolean).join(' • ');

export const albumHash = (name: string) => `#${encodeURIComponent(name)}`;

/** The album an address asks for, '' for the list */
export function albumFromHash(hash: string): string {
  try {
    return decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return '';
  }
}

export const playerUrl = (albumName: string) => `../player/?list=${encodeURIComponent(albumName)}`;
