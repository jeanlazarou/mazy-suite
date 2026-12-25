import type { AnyLayerId } from './analysisLayers';
import type { AnalysisRegion, AudioAnalysis } from './audioAnalysis';
import { ServerAnalysis, StemId, stemRegions, tempoFromBeats } from './stemLayers';

/** What the lanes draw, from whichever analyses are ready. */
export interface LaneData {
  /** Absent for a layer still being worked on. */
  regions: Partial<Record<AnyLayerId, AnalysisRegion[]>>;
  beats: number[];
  /** The first beat of each bar: only the server hears those. */
  downbeats: number[];
}

const STEMS: StemId[] = ['vocals', 'drums', 'bass', 'other'];

export function gatherLanes(own: AudioAnalysis | null, server: ServerAnalysis | null): LaneData {
  const data: LaneData = { regions: { ...own?.layers }, beats: own?.beats ?? [], downbeats: [] };
  if (!server) return data;

  for (const id of STEMS) data.regions[id] = stemRegions(id, server);
  // The server's beat tracker is the better one, where it found a tempo.
  const tempo = tempoFromBeats(server.beats);
  if (tempo.length) {
    data.regions.tempo = tempo;
    data.beats = server.beats;
    data.downbeats = server.downbeats;
  }
  return data;
}
