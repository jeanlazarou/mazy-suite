import React, { useEffect } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { Mp3File } from '../types';

interface AudioPlayerProps {
  audioRef: React.RefObject<HTMLAudioElement>;
  file: Mp3File | null; // plays as soon as it changes
  setIsPlaying: (playing: boolean) => void;
  onError: (error: unknown) => void;
}

export const AudioPlayer: React.FC<AudioPlayerProps> = ({ audioRef, file, setIsPlaying, onError }) => {
  const path = file?.path;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !path) return;
    audio.src = convertFileSrc(path);
    audio.play().catch(onError);
  }, [audioRef, path, onError]);

  return (
    <audio
      ref={audioRef}
      onPlay={() => setIsPlaying(true)}
      onPause={() => setIsPlaying(false)}
      onEnded={() => setIsPlaying(false)}
    />
  );
};
