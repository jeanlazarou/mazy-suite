import React, { useEffect, useMemo, useRef } from 'react';
import { Lyric, Theme } from '../types';
import { useSongTimeline } from '../hooks/useSongTimeline';
import { pictures } from '../pictures';
import { toHSL } from '../utils/hsl';
import { PlayingPicture, playPicture, startLayer } from '../vendor/layer/layer-player.js';
import interpreterUrl from '../vendor/layer/layer.wasm.gz?url';

interface LayerAnimationProps {
  lyrics: Lyric[];
  theme: Theme;
  follow: boolean;
  picture: string;
}

const loadLayer = async () => {
  const response = await fetch(interpreterUrl);
  if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
  await startLayer(await response.arrayBuffer());
};

// A picture written in Layer, with the song's lines, their times and the
// theme's colours in place of its own samples
const LayerAnimation: React.FC<LayerAnimationProps> = ({ lyrics, theme, follow, picture }) => {
  const { lines, position } = useSongTimeline(lyrics, follow);
  const boxRef = useRef<HTMLDivElement>(null);
  const playing = useRef<PlayingPicture | null>(null);

  const data = useMemo(() => ({
    lines: lines.map(({ start, end, text }) => ({ start, end, text })),
    background: toHSL(theme.backgroundColor),
    // With random colours, the picture's own
    ...(Array.isArray(theme.textColors) ? { colours: theme.textColors.map(toHSL) } : {})
  }), [lines, theme]);
  const dataRef = useRef(data);

  useEffect(() => {
    dataRef.current = data;
    playing.current?.update(data);
  }, [data]);

  useEffect(() => {
    let left = false;
    loadLayer()
      .then(() => {
        if (left || !boxRef.current) return;
        playing.current = playPicture(boxRef.current, pictures[picture], {
          data: dataRef.current,
          time: position,
          onProblem: problem => { if (problem) console.error(`Picture ${picture}:`, problem); }
        });
      })
      .catch(error => console.error(`No picture ${picture}:`, error));

    return () => {
      left = true;
      playing.current?.stop();
      playing.current = null;
    };
  }, [picture, position]);

  return (
    <div ref={boxRef} style={{
      position: 'relative',
      width: '100vw',
      height: '100vh',
      overflow: 'hidden',
      background: theme.backgroundColor
    }} />
  );
};

export default LayerAnimation;
