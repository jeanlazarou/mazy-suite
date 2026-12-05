import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { READY_MESSAGE, VIEW_MESSAGE } from '../player.js';
import { DESKTOP_WIDTH, PHONE_WIDTH, playerOrigin, previewUrl } from '../preview.js';

// the dev server's first visit compiles the whole player, which takes a while
const SILENCE = 12000;

export function useBoxSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const element = ref.current;

    if (!element) return undefined;

    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);

      setSize((size) => (size.width === width && size.height === height ? size : { width, height }));
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return [ref, size];
}

// The player's description preview, drawn at a desktop's or a phone's width
// and scaled down into `width` × `height`. The address is set once, when the
// frame is made (give it a `key` to make a new one); changes of theme and
// switches are sent as messages, so the frame keeps its scroll position.
export function PreviewFrame({ playerUrl, list, view, width, height, interactive = true, onLoad, onReady, onSilent, title }) {
  const frame = useRef(null);
  const [src] = useState(() => previewUrl(playerUrl, list, view));
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  const callbacks = useRef({});

  callbacks.current = { onLoad, onReady, onSilent };

  const origin = playerOrigin(src);
  const viewKey = JSON.stringify(view);

  useEffect(() => {
    const onMessage = (event) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.type !== READY_MESSAGE) return;

      readyRef.current = true;
      setReady(true);
      callbacks.current.onReady?.(event.data);
    };

    window.addEventListener('message', onMessage);

    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!ready || !origin) return;

    frame.current?.contentWindow?.postMessage({ type: VIEW_MESSAGE, ...JSON.parse(viewKey) }, origin);
  }, [ready, viewKey, origin]);

  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const loaded = () => {
    callbacks.current.onLoad?.();

    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!readyRef.current) callbacks.current.onSilent?.();
    }, SILENCE);
  };

  const virtualWidth = view.mobile ? PHONE_WIDTH : DESKTOP_WIDTH;
  const boxWidth = Math.min(width, virtualWidth);
  const scale = boxWidth / virtualWidth;

  if (!(scale > 0) || !(height > 0)) return null;

  return (
    <div className="preview-frame" style={{ width: boxWidth, height }}>
      <iframe
        ref={frame}
        src={src}
        title={title}
        onLoad={loaded}
        tabIndex={interactive ? 0 : -1}
        style={{
          width: virtualWidth,
          height: height / scale,
          transform: `scale(${scale})`,
          pointerEvents: interactive ? 'auto' : 'none',
        }}
      />
    </div>
  );
}
