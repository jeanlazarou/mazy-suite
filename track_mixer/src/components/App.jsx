import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useMixStore, selectView, selectTotalDuration } from '../state/store';
import { loadDemoStems } from '../actions/load_demo_stems';
import { openSharedSong } from '../actions/open_shared_song';
import { addVariation } from '../actions/add_variation';
import { hasUnsentChanges } from '../state/versions';
import { parseLink } from '../model/variation';
import { fetchSuiteSongs } from '../api';
import { setView } from '../actions/set_view';
import { useHotkeys } from '../HotkeysMapping';
import Transport from './Transport';
import Ruler from './Ruler';
import TrackRow from './TrackRow';
import GroupRow from './GroupRow';
import MasterRow from './MasterRow';
import Cursor from './Cursor';
import HelpBox from './HelpBox';
import VersionBar from './VersionBar';
import ShareBox from './ShareBox';

let started = false; // once, though StrictMode runs effects twice

export default function App() {
  // Members of a collapsed group are hidden; the group line stays.
  const trackIds = useMixStore(useShallow((s) =>
    s.tracks.filter((t) => !t.group || !s.collapsedGroups[t.group]).map((t) => t.id)
  ));
  const groupIds = useMixStore(useShallow((s) => s.groups.map((g) => g.id)));
  const rowsRef = useRef(null);
  useHotkeys();

  const loading = useMixStore((s) => s.loading);
  const loadError = useMixStore((s) => s.loadError);

  useEffect(() => {
    if (started) return;
    started = true;
    const link = parseLink(window.location.hash);
    if (link) openSharedSong(link);
    else {
      loadDemoStems();
      fetchSuiteSongs().then((songs) => useMixStore.setState({ suite: songs !== null }));
    }
  }, []);

  // Another link typed or pasted in the address bar
  useEffect(() => {
    const onHashChange = () => {
      const link = parseLink(window.location.hash);
      if (link?.v && link.song === useMixStore.getState().shared?.dir) addVariation(link.v);
      else window.location.reload();
    };
    const onLeave = (e) => {
      if (hasUnsentChanges(useMixStore.getState())) e.preventDefault();
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('beforeunload', onLeave);
    };
  }, []);

  // Ctrl+wheel zooms around the pointer; horizontal / shift+wheel pans.
  // Native listener: React's synthetic wheel handler can't preventDefault.
  useEffect(() => {
    const el = rowsRef.current;
    const onWheel = (e) => {
      const s = useMixStore.getState();
      const total = selectTotalDuration(s);
      if (!total) return;
      const view = selectView(s);
      // measure the ruler's lane: the one time axis all rows align to
      const rect = el.querySelector('.ruler-row .lane').getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const at = view.start + frac * view.duration;
        const duration = view.duration * (e.deltaY > 0 ? 1.25 : 0.8);
        setView(at - frac * duration, duration >= total ? null : duration);
      } else if (e.deltaX !== 0 || e.shiftKey) {
        e.preventDefault();
        if (view.duration >= total) return;
        const delta = ((e.deltaX || e.deltaY) / rect.width) * view.duration;
        setView(view.start + delta, view.duration);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div className="app">
      <Transport />
      <VersionBar />
      {loading && (
        <p className="status" role="status">
          Loading {loading.title || 'the song'}…{loading.total > 0 && ` ${loading.done} of ${loading.total} stems`}
        </p>
      )}
      {loadError && <p className="status problem" role="alert">{loadError}</p>}
      <div className="rows" ref={rowsRef}>
        <div className="row ruler-row">
          <div className="head" />
          <div className="lane"><Ruler /></div>
        </div>
        <div className="tracks-scroll">
          {trackIds.map((id) => <TrackRow key={id} laneId={id} />)}
          {groupIds.map((id) => <GroupRow key={id} laneId={id} />)}
        </div>
        <MasterRow />
        <Cursor />
      </div>
      <HelpBox />
      <ShareBox />
    </div>
  );
}
