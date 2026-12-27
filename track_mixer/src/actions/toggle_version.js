import { useMixStore } from '../state/store';
import { switchVersion } from './switch_version';

// V: back and forth between the version shown and the one before it, or the
// original when there was none
export const toggleVersion = () => {
  const { versions, activeVersion, previousVersion } = useMixStore.getState();
  if (versions.length < 2) return;
  const back = versions.find((v) => v.id === previousVersion && v.id !== activeVersion)
    ?? versions.find((v) => v.id !== activeVersion);
  switchVersion(back.id);
};
