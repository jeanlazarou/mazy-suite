import { useState, useEffect } from 'react';
import { LyricLine } from '../types';
import { parseSRT, getLyricFileName } from '../utils/srtParser';
import { DATA } from '../utils/paths';

export function useLyrics(trackTitle: string | null) {
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLyrics([]);
    setError(null);
    if (!trackTitle) {
      setLoading(false);
      return;
    }
    const load = new AbortController();

    const loadLyrics = async () => {
      setLoading(true);

      try {
        const fileName = getLyricFileName(trackTitle);
        const response = await fetch(`${DATA}/lyrics/${fileName}.srt`, { signal: load.signal });
        
        if (!response.ok) {
          throw new Error(`Lyrics not found for "${fileName}"`);
        }
        
        const srtContent = await response.text();
        if (load.signal.aborted) return;
        setLyrics(parseSRT(srtContent));
      } catch (err) {
        if (load.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load lyrics');
      }
      setLoading(false);
    };

    loadLyrics();
    return () => load.abort();
  }, [trackTitle]);

  const getCurrentLyric = (currentTime: number): LyricLine | null => {
    return lyrics.find(lyric => 
      currentTime >= lyric.startTime && currentTime <= lyric.endTime
    ) || null;
  };

  const getUpcomingLyrics = (currentTime: number, count: number = 3): LyricLine[] => {
    const currentIndex = lyrics.findIndex(lyric => 
      currentTime >= lyric.startTime && currentTime <= lyric.endTime
    );
    
    if (currentIndex === -1) {
      const nextIndex = lyrics.findIndex(lyric => lyric.startTime > currentTime);
      return nextIndex !== -1 ? lyrics.slice(nextIndex, nextIndex + count) : [];
    }
    
    return lyrics.slice(currentIndex + 1, currentIndex + 1 + count);
  };

  return {
    lyrics,
    loading,
    error,
    getCurrentLyric,
    getUpcomingLyrics
  };
}