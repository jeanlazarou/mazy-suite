import { useMixStore } from '../state/store';
import { engine } from '../audio/engine';
import { showVersion } from '../state/versions';

// Hear another version of the shared song, from the same position
export const switchVersion = (id) => {
  const s = useMixStore.getState();
  if (id === s.activeVersion || !s.versions.some((v) => v.id === id)) return;
  useMixStore.setState(showVersion(s, id));
  engine.modelChanged();
};
