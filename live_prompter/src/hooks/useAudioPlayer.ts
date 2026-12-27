import { useState, useRef, useCallback, useEffect } from 'react';
import { PlayerState, Track, LyricLine } from '../types';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.js';

// Enough to draw the waveform, wavesurfer's own default
const WAVEFORM_SAMPLE_RATE = 8000;

/** Decodes a song for its waveform. Fails if the file isn't audio. */
async function decodeForWaveform(blob: Blob) {
  const context = new OfflineAudioContext(1, 1, WAVEFORM_SAMPLE_RATE);
  const buffer = await context.decodeAudioData(await blob.arrayBuffer());
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  return { channels, duration: buffer.duration };
}

export function useAudioPlayer() {
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const regionsPluginRef = useRef<RegionsPlugin | null>(null);
  const [playerState, setPlayerState] = useState<PlayerState>({
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 85
  });
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  // The song being loaded: loading another one aborts it
  const loadRef = useRef<AbortController | null>(null);
  // False meanwhile: the previous song's last ticks still come in
  const loadedRef = useRef(false);
  const playWhenReadyRef = useRef(false);
  // A song chosen before the waveform is on the page
  const pendingTrackRef = useRef<Track | null>(null);

  const updatePlayerState = useCallback(() => {
    if (wavesurferRef.current && isReady) {
      const currentTime = wavesurferRef.current.getCurrentTime() || 0;
      const duration = wavesurferRef.current.getDuration() || 0;

      setPlayerState(prev => ({
        ...prev,
        currentTime,
        duration
      }));
    }
  }, [isReady]);

  const loadIntoWaveSurfer = useCallback(async (track: Track) => {
    const wavesurfer = wavesurferRef.current;
    if (!wavesurfer) return;

    pendingTrackRef.current = null;
    loadRef.current?.abort();
    const load = new AbortController();
    loadRef.current = load;

    loadedRef.current = false;
    setIsReady(false);
    regionsPluginRef.current?.clearRegions();
    wavesurfer.pause();
    wavesurfer.setTime(0);
    wavesurfer.setVolume(track.volume / 100);

    try {
      const response = await fetch(track.url, { signal: load.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const { channels, duration } = await decodeForWaveform(blob);
      if (load.signal.aborted) return;

      const audioReady = new Promise<void>(resolve => {
        wavesurfer.getMediaElement().addEventListener('canplay', () => resolve(), { once: true });
      });
      await wavesurfer.load(URL.createObjectURL(blob), channels, duration);
      await audioReady;
      if (load.signal.aborted) return;

      wavesurfer.setTime(0);
      loadedRef.current = true;
      setPlayerState(prev => ({ ...prev, duration, currentTime: 0 }));
      setIsReady(true);
      if (playWhenReadyRef.current) await wavesurfer.play();
    } catch (error) {
      if (load.signal.aborted) return;
      console.error('Failed to load track:', error);
      setError('Unable to load or play this audio file. The file may be missing or corrupted.');
    }
  }, []);

  const initializeWaveSurfer = useCallback((container: HTMLElement) => {
    // Destroy existing instance if any
    if (wavesurferRef.current) {
      wavesurferRef.current.destroy();
      wavesurferRef.current = null;
    }

    // Create regions plugin
    const regionsPlugin = RegionsPlugin.create();
    regionsPluginRef.current = regionsPlugin;

    // Create WaveSurfer with regions plugin
    const wavesurfer = WaveSurfer.create({
      container,
      waveColor: '#94a3b8',
      progressColor: '#6366f1',
      cursorColor: '#ef4444',
      height: 220,
      normalize: true,
      backend: 'WebAudio',
      mediaControls: false,
      interact: true,
      fillParent: true,
      minPxPerSec: 50,
      hideScrollbar: true,
      plugins: [regionsPlugin],
    });

    const handleTimeUpdate = () => {
      if (wavesurferRef.current && loadedRef.current) {
        const currentTime = wavesurferRef.current.getCurrentTime() || 0;
        const duration = wavesurferRef.current.getDuration() || 0;

        setPlayerState(prev => ({
          ...prev,
          currentTime,
          duration
        }));
      }
    };

    const handlePlay = () => {
      setPlayerState(prev => ({ ...prev, isPlaying: true }));
    };

    const handlePause = () => {
      setPlayerState(prev => ({ ...prev, isPlaying: false }));
    };

    const handleFinish = () => {
      setPlayerState(prev => ({ ...prev, isPlaying: false }));
    };

    const handleError = (error: unknown) => {
      console.error('WaveSurfer error:', error);
      setError('Unable to load or play this audio file. The file may be missing or corrupted.');
      setPlayerState(prev => ({ ...prev, isPlaying: false }));
      setIsReady(false);
    };

    // Add event listeners
    wavesurfer.on('audioprocess', handleTimeUpdate);
    wavesurfer.on('seeking', handleTimeUpdate);
    wavesurfer.on('play', handlePlay);
    wavesurfer.on('pause', handlePause);
    wavesurfer.on('finish', handleFinish);
    wavesurfer.on('error', handleError);

    wavesurferRef.current = wavesurfer;
    if (pendingTrackRef.current) loadIntoWaveSurfer(pendingTrackRef.current);
    return wavesurfer;
  }, [loadIntoWaveSurfer]);

  const createLyricRegions = useCallback((lyrics: LyricLine[]) => {
    if (!regionsPluginRef.current || !wavesurferRef.current || !isReady || lyrics.length === 0) {
      return;
    }

    const regionsPlugin = regionsPluginRef.current;
    const wavesurfer = wavesurferRef.current;
    const duration = wavesurfer.getDuration();

    if (!duration) return;

    // Clear existing regions
    regionsPlugin.clearRegions();

    // Create regions for each lyric
    lyrics.forEach((lyric) => {
      try {
        regionsPlugin.addRegion({
          start: lyric.startTime,
          end: lyric.endTime,
          color: 'rgba(99, 102, 241, 0.2)',
          drag: false,
          resize: false,
          id: `lyric-${lyric.id}`,
          content: lyric.text,
        });
      } catch (error) {
        console.warn(`Failed to create region for lyric ${lyric.id}:`, error);
      }
    });
  }, [isReady]);

  const loadTrack = useCallback((track: Track, autoPlay: boolean = false) => {
    playWhenReadyRef.current = autoPlay;
    setError(null);
    setCurrentTrack(track);
    setPlayerState({ volume: track.volume, isPlaying: false, currentTime: 0, duration: 0 });

    if (wavesurferRef.current) loadIntoWaveSurfer(track);
    else pendingTrackRef.current = track;
  }, [loadIntoWaveSurfer]);

  useEffect(() => () => loadRef.current?.abort(), []);

  const play = useCallback(() => {
    playWhenReadyRef.current = true;
    if (wavesurferRef.current && isReady) {
      wavesurferRef.current.play().then(() => {
        setPlayerState(prev => ({ ...prev, isPlaying: true }));
        setError(null);
      }).catch(error => {
        console.error('Play failed:', error);
        setError('Unable to play this audio file. The file may be missing, corrupted, or in an unsupported format.');
        setPlayerState(prev => ({ ...prev, isPlaying: false }));
      });
    }
  }, [isReady]);

  const pause = useCallback(() => {
    playWhenReadyRef.current = false;
    if (wavesurferRef.current) {
      wavesurferRef.current.pause();
      setPlayerState(prev => ({ ...prev, isPlaying: false }));
    }
  }, []);

  const stop = useCallback(() => {
    playWhenReadyRef.current = false;
    if (wavesurferRef.current) {
      wavesurferRef.current.stop();
      setPlayerState(prev => ({ ...prev, isPlaying: false, currentTime: 0 }));
    }
  }, []);

  const seekTo = useCallback((time: number) => {
    if (wavesurferRef.current && isReady) {
      const duration = wavesurferRef.current.getDuration();
      if (duration > 0) {
        wavesurferRef.current.seekTo(time / duration);
        updatePlayerState();
      }
    }
  }, [isReady, updatePlayerState]);

  const setVolume = useCallback((volume: number) => {
    if (wavesurferRef.current) {
      wavesurferRef.current.setVolume(volume / 100);
      setPlayerState(prev => ({ ...prev, volume }));
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    wavesurferRef,
    regionsPluginRef,
    playerState,
    currentTrack,
    error,
    isReady,
    initializeWaveSurfer,
    createLyricRegions,
    loadTrack,
    play,
    pause,
    stop,
    seekTo,
    setVolume,
    clearError
  };
}