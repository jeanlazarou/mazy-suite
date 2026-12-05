import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useSetAtom } from "jotai";
import queryString from "query-string";
import { Context as ResponsiveContext } from "react-responsive";

import * as api from "./api";
import { playlist, showTimeline, songsMetadata } from "./atoms";
import { darkMode } from "./DarkModeToggle";
import { DescriptionContent } from "./DescriptionModal";
import { VERSION } from "./features";
import { PlayerModal } from "./PlayerModal";
import { READY_MESSAGE, VIEW_MESSAGE, readView } from "./previewView";

// `useIsMobile` reads the screen's width, not the window's, so a preview in a
// narrow frame would still be drawn for a desktop: say which one it is
const PHONE = { deviceWidth: 390 };
const DESKTOP = { deviceWidth: 1440 };

// One album's description panel and nothing else: no audio is loaded, and
// the theme, the timeline, dark mode and phone layout come from the URL or
// from the embedding page (`readView` keeps only known values).
export function DescriptionPreview({ list }) {
  const [view, setView] = useState(() =>
    readView(queryString.parse(window.location.search))
  );
  const [loaded, setLoaded] = useState(null);

  const setPlaylist = useSetAtom(playlist);
  const setMetadata = useSetAtom(songsMetadata);
  const setTimeline = useSetAtom(showTimeline);
  const setDark = useSetAtom(darkMode);

  useEffect(() => {
    if (!list) return;

    let current = true;
    const url = api.listAddress(list);

    api
      .loadPlaylist(url)
      .then(async (definition) => {
        const description = await api.loadPlaylistDescription(url, definition);

        if (current) setLoaded({ definition, description });
      })
      .catch((error) => {
        if (current) setLoaded({ error: String(error) });
      });

    return () => {
      current = false;
    };
  }, [list]);

  useEffect(() => {
    const onMessage = ({ data }) => {
      if (data?.type !== VIEW_MESSAGE) return;

      setView((current) => ({ ...current, ...readView(data) }));
    };

    window.addEventListener("message", onMessage);

    return () => window.removeEventListener("message", onMessage);
  }, []);

  useLayoutEffect(() => {
    setTimeline(Boolean(view.timeline));
  }, [view.timeline, setTimeline]);

  // not saved: the player's own dark-mode switch is left as it was
  useLayoutEffect(() => {
    if (view.dark !== undefined) setDark(view.dark);
  }, [view.dark, setDark]);

  useLayoutEffect(() => {
    if (!loaded?.definition) return;

    const { definition, description } = loaded;

    setPlaylist(definition.playlist);
    setMetadata({
      description: view.theme ? { ...description, theme: view.theme } : description,
      trackImage: definition.trackImage,
    });
  }, [loaded, view.theme, setPlaylist, setMetadata]);

  useEffect(() => {
    if (!loaded || window.parent === window) return;

    window.parent.postMessage(
      {
        type: READY_MESSAGE,
        version: VERSION.version,
        list,
        error: loaded.error ?? null,
      },
      "*"
    );
  }, [loaded, list]);

  const device = useMemo(() => (view.mobile ? PHONE : DESKTOP), [view.mobile]);

  if (!list) {
    return (
      <p className="description-preview-message">
        No album to preview: add <code>&amp;list=</code> and the album&apos;s
        name to the address.
      </p>
    );
  }

  if (loaded?.error) {
    return (
      <p className="description-preview-message">
        Could not load the album &quot;{list}&quot;: {loaded.error}
      </p>
    );
  }

  return (
    <ResponsiveContext.Provider value={device}>
      <PlayerModal
        open
        toolbar={false}
        visibleHeight="100%"
        style={{ top: 0, height: "100%" }}
      >
        {loaded ? <DescriptionContent /> : <div>Loading playlist description...</div>}
      </PlayerModal>
    </ResponsiveContext.Provider>
  );
}
