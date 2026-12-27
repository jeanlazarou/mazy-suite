/**
 * AudioSegmentLoader
 *
 * Loads audio files, extracts first/last segments of the longest preview
 * length, and plays them using HTML5 Audio elements for reliable playback
 * control. Caches the segments' AudioBuffers for fast repeated access; a segment is
 * trimmed to the current preview length only when played, so changing the
 * length needs no reloading.
 */

import { AudioSegments, LoadStatus } from './types';
import { MAX_PREVIEW } from './PreviewDial';
import { fetchPatiently } from './fetching';

class AudioSegmentLoader {
  private audioContext: AudioContext;
  /** The segments of each track, loaded or on their way */
  private loads: Map<string, Promise<AudioSegments>>;
  /** Cancels the loads of the album being left */
  private leaving: AbortController;
  private currentAudio: HTMLAudioElement | null;
  private currentBlobUrl: string | null;
  /** Settles the promise of the segment playing, when it is stopped early */
  private currentResolve: (() => void) | null;

  /**
   * Called with the track URL, playback progress (0..1) and which segment
   * ('start' or 'end') is currently playing, or (null, 0, null) when
   * playback stops.
   */
  onProgress: ((trackUrl: string | null, progress: number, segment: 'start' | 'end' | null) => void) | null;

  /** Called when a track starts loading, is ready, or could not be loaded */
  onStatus: ((trackUrl: string, status: LoadStatus) => void) | null;

  /** Volume of each track, 0 to 1 (1 when not given) */
  volumes: Map<string, number>;

  /** How much of a segment is played, in seconds (at most MAX_PREVIEW) */
  previewSeconds: number;

  constructor() {
    this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    this.loads = new Map();
    this.leaving = new AbortController();
    this.volumes = new Map();
    this.previewSeconds = 10;
    this.currentAudio = null;
    this.currentBlobUrl = null;
    this.currentResolve = null;
    this.onProgress = null;
    this.onStatus = null;
  }

  /**
   * Load first and last segments of an audio file, once: asking again while it
   * loads waits for the same load. A load that failed is tried again.
   * @param url - Audio file URL
   * @returns Promise resolving to start and end segments
   */
  loadSegments(url: string): Promise<AudioSegments> {
    const known = this.loads.get(url);
    if (known) return known;

    const { signal } = this.leaving;
    const load = this.fetchSegments(url, signal);
    this.loads.set(url, load);
    this.onStatus?.(url, 'loading');

    load.then(
      () => {
        if (!signal.aborted) this.onStatus?.(url, 'ready');
      },
      error => {
        if (signal.aborted) return;
        console.error(`Error loading segments for ${url}:`, error);
        this.loads.delete(url);
        this.onStatus?.(url, 'failed');
      }
    );

    return load;
  }

  private async fetchSegments(url: string, signal: AbortSignal): Promise<AudioSegments> {
    // Fetch the entire file (simplified approach for reliable decoding)
    const response = await fetchPatiently(url, signal);
    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);

    return {
      start: this.extractSegment(audioBuffer, 0, Math.min(MAX_PREVIEW, audioBuffer.duration)),
      end: this.extractSegment(audioBuffer, Math.max(0, audioBuffer.duration - MAX_PREVIEW), audioBuffer.duration)
    };
  }

  /**
   * Extract a time segment from an AudioBuffer
   * @param source - Source audio buffer
   * @param startTime - Start time in seconds
   * @param endTime - End time in seconds
   * @returns New buffer containing only the segment
   */
  private extractSegment(source: AudioBuffer, startTime: number, endTime: number): AudioBuffer {
    const sampleRate = source.sampleRate;
    const startSample = Math.floor(startTime * sampleRate);
    const endSample = Math.min(source.length, Math.ceil(endTime * sampleRate));
    const segmentLength = endSample - startSample;

    const segment = this.audioContext.createBuffer(
      source.numberOfChannels,
      segmentLength,
      sampleRate
    );

    // Copy each channel
    for (let channel = 0; channel < source.numberOfChannels; channel++) {
      const sourceData = source.getChannelData(channel);
      const segmentData = segment.getChannelData(channel);

      for (let i = 0; i < segmentLength; i++) {
        segmentData[i] = sourceData[startSample + i];
      }
    }

    return segment;
  }

  /**
   * The part of a cached segment to play: the first previewSeconds of a
   * beginning, the last previewSeconds of an ending
   */
  private preview(buffer: AudioBuffer, segment?: 'start' | 'end'): AudioBuffer {
    const length = this.previewSeconds;
    if (!segment || buffer.duration <= length) return buffer;
    return segment === 'start'
      ? this.extractSegment(buffer, 0, length)
      : this.extractSegment(buffer, buffer.duration - length, buffer.duration);
  }

  /**
   * Convert AudioBuffer to WAV Blob
   * @param buffer - AudioBuffer to convert
   * @returns Blob containing WAV data
   */
  private audioBufferToWavBlob(buffer: AudioBuffer): Blob {
    const length = buffer.length * buffer.numberOfChannels * 2 + 44;
    const arrayBuffer = new ArrayBuffer(length);
    const view = new DataView(arrayBuffer);
    const channels: Float32Array[] = [];
    let offset = 0;
    let pos = 0;

    // Write WAV header
    const setUint16 = (data: number) => {
      view.setUint16(pos, data, true);
      pos += 2;
    };
    const setUint32 = (data: number) => {
      view.setUint32(pos, data, true);
      pos += 4;
    };

    // "RIFF" chunk descriptor
    setUint32(0x46464952); // "RIFF"
    setUint32(length - 8); // file length - 8
    setUint32(0x45564157); // "WAVE"

    // "fmt " sub-chunk
    setUint32(0x20746d66); // "fmt "
    setUint32(16); // chunk length
    setUint16(1); // PCM
    setUint16(buffer.numberOfChannels);
    setUint32(buffer.sampleRate);
    setUint32(buffer.sampleRate * 2 * buffer.numberOfChannels); // byte rate
    setUint16(buffer.numberOfChannels * 2); // block align
    setUint16(16); // bits per sample

    // "data" sub-chunk
    setUint32(0x61746164); // "data"
    setUint32(length - pos - 4);

    // Write interleaved data
    for (let i = 0; i < buffer.numberOfChannels; i++) {
      channels.push(buffer.getChannelData(i));
    }

    offset = pos;
    for (let i = 0; i < buffer.length; i++) {
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const sample = Math.max(-1, Math.min(1, channels[channel][i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }

  /**
   * Play an AudioBuffer
   * @param buffer - Buffer to play
   * @param trackUrl - URL of the track this segment belongs to (for progress reporting)
   * @param segment - Which segment of the track this buffer is ('start' or 'end')
   * @returns Promise resolving when playback finishes or is stopped
   */
  play(buffer: AudioBuffer, trackUrl?: string, segment?: 'start' | 'end'): Promise<void> {
    return new Promise((resolve) => {
      // Stop any currently playing audio
      this.stopCurrentSource();

      // Convert the part to hear to a WAV Blob
      const blob = this.audioBufferToWavBlob(this.preview(buffer, segment));
      const blobUrl = URL.createObjectURL(blob);

      // Create Audio element
      const audio = new Audio(blobUrl);
      audio.volume = this.volumes.get(trackUrl ?? '') ?? 1;

      const cleanup = () => {
        if (this.currentResolve === resolve) this.currentResolve = null;
        if (this.currentAudio === audio) {
          this.currentAudio = null;
          this.onProgress?.(null, 0, null);
        }
        if (this.currentBlobUrl === blobUrl) {
          URL.revokeObjectURL(blobUrl);
          this.currentBlobUrl = null;
        }
      };

      if (trackUrl && segment) {
        audio.ontimeupdate = () => {
          if (this.currentAudio === audio && audio.duration > 0) {
            this.onProgress?.(trackUrl, audio.currentTime / audio.duration, segment);
          }
        };
      }

      audio.onended = () => {
        cleanup();
        resolve();
      };

      audio.onerror = () => {
        cleanup();
        resolve();
      };

      this.currentAudio = audio;
      this.currentBlobUrl = blobUrl;
      this.currentResolve = resolve;

      if (trackUrl && segment) {
        this.onProgress?.(trackUrl, 0, segment);
      }

      audio.play().catch(() => {
        cleanup();
        resolve();
      });
    });
  }

  /**
   * Stop the currently playing audio source
   */
  stopCurrentSource(): void {
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
      this.onProgress?.(null, 0, null);
    }

    if (this.currentBlobUrl) {
      URL.revokeObjectURL(this.currentBlobUrl);
      this.currentBlobUrl = null;
    }

    // A paused element never fires 'ended': settle its promise here, or
    // whoever awaits it (a replay, a run of transitions) hangs forever
    const resolve = this.currentResolve;
    this.currentResolve = null;
    resolve?.();
  }

  /** Aborted once the album being shown is left */
  get signal(): AbortSignal {
    return this.leaving.signal;
  }

  /**
   * Forget all segments, and give up on those still loading
   */
  clearCache(): void {
    this.leaving.abort();
    this.leaving = new AbortController();
    this.loads = new Map();
  }
}

export default AudioSegmentLoader;
