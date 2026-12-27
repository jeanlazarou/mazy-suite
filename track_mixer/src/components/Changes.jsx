import { useMixStore, getLane } from '../state/store';
import { originalLane, selectActiveVersion, selectOriginal } from '../state/versions';
import { laneChanges } from '../model/variation';

// On a lane's header: what this version changes in it, from the original
export default function Changes({ laneId }) {
  const changes = useMixStore((s) => {
    const active = selectActiveVersion(s);
    const lane = getLane(s, laneId);
    if (!lane || !active || active.kind === 'original') return '';
    return laneChanges(lane, s, originalLane(s, lane), selectOriginal(s).mix).join(', ');
  });
  return changes && <div className="changes" title="Different from the original mix">● {changes}</div>;
}
