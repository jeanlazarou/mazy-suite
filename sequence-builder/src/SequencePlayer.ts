/**
 * SequencePlayer
 *
 * Manages playback of track sequences, including transitions
 */

import AudioSegmentLoader from './AudioSegmentLoader';
import { mapLimit } from './fetching';
import { AudioSegments, LoadStatus, Track } from './types';

/** Songs loaded at once: each is decoded whole, some 90 MB for four minutes */
const LOADS_AT_ONCE = 3;

/** An album file's volume (0 to 100, a number or a string) as the player applies it */
export function trackVolume(volume?: number | string): number {
  const v = Number(volume ?? 100);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v / 100)) : 1;
}

class SequencePlayer {
  private loader: AudioSegmentLoader;
  private currentSessionId: number;
  private skipCount: number;

  constructor() {
    this.loader = new AudioSegmentLoader();
    this.currentSessionId = 0;
    this.skipCount = 0;
  }

  /**
   * Register a listener for playback progress.
   * Receives the URL of the track whose segment is playing, its progress
   * (0..1) and which segment ('start' or 'end') is playing, or
   * (null, 0, null) when playback stops.
   */
  set onProgress(callback: ((trackUrl: string | null, progress: number, segment: 'start' | 'end' | null) => void) | null) {
    this.loader.onProgress = callback;
  }

  /** Register a listener for the loading of each track */
  set onStatus(callback: ((trackUrl: string, status: LoadStatus) => void) | null) {
    this.loader.onStatus = callback;
  }

  /**
   * How many seconds of an ending or a beginning are played. Takes effect
   * from the next segment played; the segments are not reloaded.
   */
  set previewSeconds(seconds: number) {
    this.loader.previewSeconds = seconds;
  }

  /** The segments, or null when they can't be loaded (reported by onStatus) */
  private load(url: string): Promise<AudioSegments | null> {
    return this.loader.loadSegments(url).catch(() => null);
  }

  /**
   * Play the ending of a track
   * @param url - Track URL
   */
  async playEnding(url: string): Promise<void> {
    const sessionId = ++this.currentSessionId;
    const segments = await this.load(url);

    if (!segments || sessionId !== this.currentSessionId) return;

    await this.loader.play(segments.end, url, 'end');
  }

  /**
   * Play a transition: end of track A -> beginning of track B. When one of
   * them can't be loaded, only the other is heard.
   * @param urlA - First track URL
   * @param urlB - Second track URL
   */
  async playTransition(urlA: string, urlB: string): Promise<void> {
    const sessionId = ++this.currentSessionId;

    const [segmentsA, segmentsB] = await Promise.all([this.load(urlA), this.load(urlB)]);
    if (sessionId !== this.currentSessionId) return; // Cancelled

    if (segmentsA) await this.loader.play(segmentsA.end, urlA, 'end');
    if (sessionId !== this.currentSessionId) return; // Cancelled

    if (segmentsB) await this.loader.play(segmentsB.start, urlB, 'start');
  }

  /**
   * Play a full sequence with transitions, passing over the tracks that
   * can't be loaded
   * @param urls - Array of track URLs
   * @param onTrackChange - Callback invoked when track changes (index) => void
   */
  async playSequence(urls: string[], onTrackChange: (index: number) => void): Promise<void> {
    const sessionId = ++this.currentSessionId;

    for (let i = 0; i < urls.length; i++) {
      onTrackChange(i);
      const segments = await this.load(urls[i]);
      if (sessionId !== this.currentSessionId) return; // Cancelled
      if (!segments) continue;

      // the first track has no beginning to hear, the last no ending
      if (i > 0) {
        await this.loader.play(segments.start, urls[i], 'start');
        if (sessionId !== this.currentSessionId) return; // Cancelled
      }
      if (i === 0 || i < urls.length - 1) {
        await this.loader.play(segments.end, urls[i], 'end');
        if (sessionId !== this.currentSessionId) return; // Cancelled
      }
    }
  }

  /**
   * Try one track against others: for each candidate in turn, the source's
   * ending then the candidate's beginning
   * @param source - URL of the track the transitions start from
   * @param candidates - URLs of the tracks to try after it, in order
   * @param onCandidate - Called with the index of the candidate being tried
   */
  async playTransitionsFrom(
    source: string,
    candidates: string[],
    onCandidate: (index: number) => void
  ): Promise<void> {
    const sessionId = ++this.currentSessionId;

    const from = await this.load(source);
    if (!from) return;

    for (let i = 0; i < candidates.length; i++) {
      if (sessionId !== this.currentSessionId) return;

      onCandidate(i);
      const skipAt = this.skipCount;

      const to = await this.load(candidates[i]);
      if (sessionId !== this.currentSessionId) return;
      if (!to || this.skipCount !== skipAt) continue;

      await this.loader.play(from.end, source, 'end');
      if (sessionId !== this.currentSessionId) return;
      if (this.skipCount !== skipAt) continue; // skipped during the ending

      await this.loader.play(to.start, candidates[i], 'start');
    }
  }

  /**
   * Move on to the next candidate of playTransitionsFrom, wherever the
   * current one is (its source's ending or its own beginning)
   */
  skip(): void {
    this.skipCount++;
    this.loader.stopCurrentSource();
  }

  /**
   * Pre-load the segments of tracks, a few at a time. One that fails doesn't
   * keep the others from being tested.
   */
  async preloadTracks(tracks: Track[]): Promise<void> {
    const { signal } = this.loader;
    tracks.forEach(t => this.loader.volumes.set(t.url, trackVolume(t.volume)));
    await mapLimit(tracks, LOADS_AT_ONCE, async ({ url }) => {
      if (!signal.aborted) await this.load(url);
    });
  }

  /**
   * Stop current playback
   */
  stop(): void {
    this.currentSessionId++; // Invalidate all running sessions
    this.loader.stopCurrentSource();
  }

  /**
   * Clear all cached audio data
   */
  clearCache(): void {
    this.loader.clearCache();
  }
}

export default SequencePlayer;
